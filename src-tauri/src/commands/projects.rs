use crate::db::models::{Activity, Project, ProjectInput, SearchResult};
use crate::db::{compute_next_client_update_due_at, new_id, now, DbConnection};
use crate::error::{AppError, AppResult};
use crate::rules::{rules, upfront_price};
use rusqlite::{params, Connection, Row};
use tauri::State;

/// Project columns plus the figures every list and card needs.
const SELECT_PROJECT: &str = "
    SELECT p.*,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE project_id = p.id) AS paid_amount,
        (SELECT COUNT(*) FROM project_checklist_items i WHERE i.project_id = p.id
            AND NOT EXISTS (SELECT 1 FROM project_checklist_items c WHERE c.parent_id = i.id)) AS steps_total,
        (SELECT COUNT(*) FROM project_checklist_items i WHERE i.project_id = p.id AND i.done = 1
            AND NOT EXISTS (SELECT 1 FROM project_checklist_items c WHERE c.parent_id = i.id)) AS steps_done,
        (SELECT group_concat(t.name, char(31)) FROM project_tags pt
            JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id) AS tag_names
    FROM projects p";

fn row_to_project(row: &Row) -> rusqlite::Result<Project> {
    let tags: Option<String> = row.get("tag_names")?;
    Ok(Project {
        id: row.get("id")?,
        name: row.get("name")?,
        client: row.get("client")?,
        map_type: row.get("map_type")?,
        visual_style: row.get("visual_style")?,
        size: row.get("size")?,
        difficulty: row.get("difficulty")?,
        status: row.get("status")?,
        priority: row.get("priority")?,
        client_update_interval_days: row.get("client_update_interval_days")?,
        total_price: row.get("total_price")?,
        upfront_price: row.get("upfront_price")?,
        upfront_percent: row.get("upfront_percent")?,
        currency: row.get("currency")?,
        exchange_rate: row.get("exchange_rate")?,
        estimated_delivery_date: row.get("estimated_delivery_date")?,
        short_description: row.get("short_description")?,
        client_contact: row.get("client_contact")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        completed_at: row.get("completed_at")?,
        deleted_at: row.get("deleted_at")?,
        last_client_update_at: row.get("last_client_update_at")?,
        next_client_update_due_at: row.get("next_client_update_due_at")?,
        paid_amount: row.get("paid_amount")?,
        steps_total: row.get("steps_total")?,
        steps_done: row.get("steps_done")?,
        tags: tags
            .map(|t| t.split('\u{1f}').map(String::from).collect())
            .unwrap_or_default(),
    })
}

fn validate(input: &ProjectInput) -> AppResult<()> {
    let r = rules();
    let check = |ok: bool, message: &str| {
        if ok {
            Ok(())
        } else {
            Err(AppError::Validation(message.into()))
        }
    };
    check(!input.name.trim().is_empty(), "Poné un nombre.")?;
    check(!input.client.trim().is_empty(), "Poné un cliente.")?;
    check(input.total_price >= 0.0, "El precio no puede ser negativo.")?;
    check(
        (0.0..=100.0).contains(&input.upfront_percent),
        "El anticipo va de 0 a 100 %.",
    )?;
    check(input.exchange_rate > 0.0, "La tasa debe ser mayor que 0.")?;
    check(r.sizes.contains(&input.size), "Tamaño inválido.")?;
    check(
        r.difficulties.contains(&input.difficulty),
        "Dificultad inválida.",
    )?;
    check(r.statuses.contains(&input.status), "Estado inválido.")?;
    check(
        r.priorities.contains(&input.priority),
        "Prioridad inválida.",
    )?;
    check(
        r.update_intervals
            .contains(&input.client_update_interval_days),
        "Intervalo de update inválido.",
    )?;
    if let Some(date) = &input.estimated_delivery_date {
        check(
            chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").is_ok(),
            "Fecha de entrega inválida.",
        )?;
    }
    Ok(())
}

pub fn get_project_impl(conn: &Connection, id: &str) -> AppResult<Project> {
    Ok(conn.query_row(
        &format!("{SELECT_PROJECT} WHERE p.id = ?1"),
        params![id],
        row_to_project,
    )?)
}

fn query_projects(conn: &Connection, filter: &str) -> AppResult<Vec<Project>> {
    let mut stmt = conn.prepare(&format!("{SELECT_PROJECT} {filter}"))?;
    let rows = stmt.query_map([], row_to_project)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn list_projects_impl(conn: &Connection) -> AppResult<Vec<Project>> {
    query_projects(
        conn,
        "WHERE p.deleted_at IS NULL ORDER BY p.created_at DESC",
    )
}

fn add_history(conn: &Connection, id: &str, status: &str, at: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO project_status_history (id, project_id, status, changed_at) VALUES (?1, ?2, ?3, ?4)",
        params![new_id(), id, status, at],
    )?;
    Ok(())
}

/// A checklist step to create, with the sub-steps under it.
struct Seed {
    label: String,
    hours: Option<f64>,
    children: Vec<Seed>,
}

impl Seed {
    fn plain(label: String) -> Self {
        Seed {
            label,
            hours: None,
            children: Vec::new(),
        }
    }

    fn from_pack(step: &crate::packs::Step) -> Self {
        Seed {
            label: step.es.clone(),
            hours: Some(step.h),
            children: step.c.iter().map(Seed::from_pack).collect(),
        }
    }
}

fn insert_steps(conn: &Connection, project_id: &str, steps: &[Seed], at: &str) -> AppResult<()> {
    let mut position = 0_i64;
    for step in steps {
        let parent = new_id();
        let mut queue = vec![(parent.clone(), None::<String>, step)];
        while let Some((id, parent_id, seed)) = queue.pop() {
            conn.execute(
                "INSERT INTO project_checklist_items
                    (id, project_id, parent_id, label, done, position, created_at, estimate_hours)
                 VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7)",
                params![id, project_id, parent_id, seed.label, position, at, seed.hours],
            )?;
            position += 1;
            // Reversed so the first child is inserted first.
            for child in seed.children.iter().rev() {
                queue.push((new_id(), Some(id.clone()), child));
            }
        }
    }
    Ok(())
}

pub fn create_project_impl(
    conn: &Connection,
    input: ProjectInput,
    template_id: Option<&str>,
) -> AppResult<Project> {
    validate(&input)?;
    let steps: Vec<Seed> = match template_id {
        Some(template) if template.starts_with(crate::packs::PREFIX) => {
            let pack = crate::packs::find(template)
                .ok_or_else(|| AppError::NotFound("Esa plantilla ya no existe.".into()))?;
            pack.steps.iter().map(Seed::from_pack).collect()
        }
        Some(template) => {
            let json: String = conn.query_row(
                "SELECT items FROM checklist_templates WHERE id = ?1",
                params![template],
                |r| r.get(0),
            )?;
            serde_json::from_str::<Vec<String>>(&json)?
                .into_iter()
                .map(Seed::plain)
                .collect()
        }
        None => rules()
            .default_checklist
            .iter()
            .cloned()
            .map(Seed::plain)
            .collect(),
    };

    let id = new_id();
    let at = now();
    let next_due = compute_next_client_update_due_at(Some(&at), input.client_update_interval_days);

    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO projects (
            id, name, client, map_type, visual_style, size, difficulty, status, priority,
            client_update_interval_days, total_price, upfront_price, upfront_percent, currency,
            exchange_rate, estimated_delivery_date, short_description, client_contact,
            created_at, updated_at, last_client_update_at, next_client_update_due_at
        ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?19,?19,?20)",
        params![
            id,
            input.name.trim(),
            input.client.trim(),
            input.map_type,
            input.visual_style,
            input.size,
            input.difficulty,
            input.status,
            input.priority,
            input.client_update_interval_days,
            input.total_price,
            upfront_price(input.total_price, input.upfront_percent),
            input.upfront_percent,
            input.currency,
            input.exchange_rate,
            input.estimated_delivery_date,
            input.short_description,
            input.client_contact,
            at,
            next_due,
        ],
    )?;
    add_history(&tx, &id, &input.status, &at)?;
    insert_steps(&tx, &id, &steps, &at)?;
    crate::db::schema::link_clients(&tx)?;
    tx.commit()?;
    get_project_impl(conn, &id)
}

/// Records a status change. `completed_at` is kept while completed and cleared
/// on reopen so a later completion reflects the new date.
fn apply_status_change(
    conn: &Connection,
    id: &str,
    status: &str,
    at: &str,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE projects SET completed_at = CASE WHEN ?1 = 'completed' THEN COALESCE(completed_at, ?2) END
         WHERE id = ?3",
        params![status, at, id],
    )?;
    add_history(conn, id, status, at)
}

pub fn update_project_impl(conn: &Connection, id: &str, input: ProjectInput) -> AppResult<Project> {
    validate(&input)?;
    let previous = get_project_impl(conn, id)?;
    let at = now();
    let next_due = compute_next_client_update_due_at(
        previous.last_client_update_at.as_deref(),
        input.client_update_interval_days,
    );

    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE projects SET
            name = ?1, client = ?2, map_type = ?3, visual_style = ?4, size = ?5,
            difficulty = ?6, status = ?7, priority = ?8, client_update_interval_days = ?9,
            total_price = ?10, upfront_price = ?11, upfront_percent = ?12, currency = ?13,
            exchange_rate = ?14, estimated_delivery_date = ?15, short_description = ?16,
            client_contact = ?17, updated_at = ?18, next_client_update_due_at = ?19
        WHERE id = ?20",
        params![
            input.name.trim(),
            input.client.trim(),
            input.map_type,
            input.visual_style,
            input.size,
            input.difficulty,
            input.status,
            input.priority,
            input.client_update_interval_days,
            input.total_price,
            upfront_price(input.total_price, input.upfront_percent),
            input.upfront_percent,
            input.currency,
            input.exchange_rate,
            input.estimated_delivery_date,
            input.short_description,
            input.client_contact,
            at,
            next_due,
            id,
        ],
    )?;
    if input.status != previous.status {
        apply_status_change(&tx, id, &input.status, &at)?;
    }
    crate::db::schema::link_clients(&tx)?;
    tx.commit()?;
    get_project_impl(conn, id)
}

pub fn set_project_status_impl(conn: &Connection, id: &str, status: &str) -> AppResult<Project> {
    if !rules().statuses.iter().any(|s| s == status) {
        return Err(AppError::Validation("Estado inválido.".into()));
    }
    let at = now();
    let tx = conn.unchecked_transaction()?;
    let changed = tx.execute(
        "UPDATE projects SET status = ?1, updated_at = ?2 WHERE id = ?3 AND status != ?1",
        params![status, at, id],
    )?;
    if changed > 0 {
        apply_status_change(&tx, id, status, &at)?;
    }
    tx.commit()?;
    get_project_impl(conn, id)
}

fn mark_client_update_sent_impl(conn: &Connection, id: &str) -> AppResult<Project> {
    let at = now();
    let interval = get_project_impl(conn, id)?.client_update_interval_days;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE projects SET last_client_update_at = ?1, next_client_update_due_at = ?2, updated_at = ?1
         WHERE id = ?3",
        params![at, compute_next_client_update_due_at(Some(&at), interval), id],
    )?;
    tx.execute(
        "INSERT INTO reminders_log (id, project_id, type, triggered_at, acknowledged_at)
         VALUES (?1, ?2, 'client_update_sent', ?3, ?3)",
        params![new_id(), id, at],
    )?;
    tx.commit()?;
    get_project_impl(conn, id)
}

/// Moves a project to the trash (or back).
pub fn set_deleted_impl(conn: &Connection, id: &str, deleted: bool) -> AppResult<()> {
    let at = deleted.then(now);
    conn.execute(
        "UPDATE projects SET deleted_at = ?1, updated_at = ?2 WHERE id = ?3",
        params![at, now(), id],
    )?;
    Ok(())
}

/// Deletes for good; files are removed only after the database delete worked.
pub fn purge_project_impl(conn: &Connection, id: &str) -> AppResult<()> {
    // Never treat an arbitrary string as a directory name.
    if uuid::Uuid::parse_str(id).is_err() {
        return Err(AppError::Validation("Identificador inválido.".into()));
    }
    conn.execute("DELETE FROM projects WHERE id = ?1", params![id])?;
    let dir = crate::db::projects_dir().join(id);
    if dir.exists() {
        std::fs::remove_dir_all(dir)?;
    }
    Ok(())
}

/// Permanently removes projects that have been in the trash for 30 days.
pub fn purge_expired(conn: &Connection) -> AppResult<()> {
    let cutoff = (chrono::Utc::now() - chrono::Duration::days(30)).to_rfc3339();
    let ids: Vec<String> = conn
        .prepare("SELECT id FROM projects WHERE deleted_at IS NOT NULL AND deleted_at < ?1")?
        .query_map(params![cutoff], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for id in ids {
        purge_project_impl(conn, &id)?;
    }
    Ok(())
}

fn duplicate_project_impl(conn: &Connection, id: &str) -> AppResult<Project> {
    let source = get_project_impl(conn, id)?;
    let copy = create_project_impl(
        conn,
        ProjectInput {
            name: format!("{} (copia)", source.name),
            client: source.client,
            map_type: source.map_type,
            visual_style: source.visual_style,
            size: source.size,
            difficulty: source.difficulty,
            status: "waiting_payment".into(),
            priority: source.priority,
            client_update_interval_days: source.client_update_interval_days,
            total_price: source.total_price,
            upfront_percent: source.upfront_percent,
            currency: source.currency,
            exchange_rate: source.exchange_rate,
            estimated_delivery_date: None,
            short_description: source.short_description,
            client_contact: source.client_contact,
        },
        None,
    )?;

    // Replace the default steps with the original project's (not done).
    let steps = crate::commands::checklist::list_impl(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM project_checklist_items WHERE project_id = ?1",
        params![copy.id],
    )?;
    let mut ids = std::collections::HashMap::new();
    for step in &steps {
        ids.insert(step.id.clone(), new_id());
    }
    for step in &steps {
        tx.execute(
            "INSERT INTO project_checklist_items
                (id, project_id, parent_id, label, done, position, created_at, description, estimate_hours)
             VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?8)",
            params![
                ids[&step.id],
                copy.id,
                step.parent_id.as_ref().and_then(|p| ids.get(p)),
                step.label,
                step.position,
                now(),
                step.description,
                step.estimate_hours
            ],
        )?;
    }
    tx.commit()?;
    get_project_impl(conn, &copy.id)
}

fn activity_impl(conn: &Connection, id: &str) -> AppResult<Vec<Activity>> {
    let mut stmt = conn.prepare(
        "SELECT id, 'status' AS kind, changed_at AS at, status AS detail, NULL AS amount
            FROM project_status_history WHERE project_id = ?1
         UNION ALL
         SELECT id, 'step', completed_at, label, NULL
            FROM project_checklist_items WHERE project_id = ?1 AND done = 1 AND completed_at IS NOT NULL
         UNION ALL
         SELECT id, 'payment', paid_at, currency, amount FROM payments WHERE project_id = ?1
         UNION ALL
         SELECT id, 'reminder', triggered_at, type, NULL FROM reminders_log WHERE project_id = ?1
         UNION ALL
         SELECT id, 'created', created_at, name, NULL FROM projects WHERE id = ?1
         ORDER BY at DESC",
    )?;
    let rows = stmt.query_map(params![id], |r| {
        Ok(Activity {
            id: r.get(0)?,
            kind: r.get(1)?,
            at: r.get(2)?,
            detail: r.get(3)?,
            amount: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn search_impl(conn: &Connection, query: &str) -> AppResult<Vec<SearchResult>> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let escaped = query
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    let mut stmt = conn.prepare(
        "SELECT id, name, client,
            CASE
                WHEN name LIKE ?1 ESCAPE '\\' THEN 'Proyecto'
                WHEN client LIKE ?1 ESCAPE '\\' THEN 'Cliente'
                ELSE 'Notas'
            END
         FROM projects p
         WHERE deleted_at IS NULL AND (
            name LIKE ?1 ESCAPE '\\' OR client LIKE ?1 ESCAPE '\\'
            OR short_description LIKE ?1 ESCAPE '\\'
            OR EXISTS (SELECT 1 FROM quick_captures q WHERE q.project_id = p.id AND q.text LIKE ?1 ESCAPE '\\')
            OR EXISTS (SELECT 1 FROM project_checklist_items i WHERE i.project_id = p.id AND i.label LIKE ?1 ESCAPE '\\'))
         ORDER BY updated_at DESC LIMIT 12",
    )?;
    let rows = stmt.query_map(params![format!("%{escaped}%")], |r| {
        Ok(SearchResult {
            project_id: r.get(0)?,
            title: r.get(1)?,
            subtitle: r.get(2)?,
            matched: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn set_tags_impl(conn: &Connection, id: &str, tags: &[String]) -> AppResult<Project> {
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM project_tags WHERE project_id = ?1",
        params![id],
    )?;
    for tag in tags.iter().map(|t| t.trim()).filter(|t| !t.is_empty()) {
        tx.execute(
            "INSERT OR IGNORE INTO tags (id, name) VALUES (?1, ?2)",
            params![new_id(), tag],
        )?;
        tx.execute(
            "INSERT OR IGNORE INTO project_tags (project_id, tag_id)
             SELECT ?1, id FROM tags WHERE name = ?2",
            params![id, tag],
        )?;
    }
    tx.execute(
        "DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM project_tags)",
        [],
    )?;
    tx.commit()?;
    get_project_impl(conn, id)
}

#[tauri::command]
pub fn create_project(
    db: State<DbConnection>,
    input: ProjectInput,
    template_id: Option<String>,
) -> AppResult<Project> {
    create_project_impl(&db.lock(), input, template_id.as_deref())
}

#[tauri::command]
pub fn list_projects(db: State<DbConnection>) -> AppResult<Vec<Project>> {
    list_projects_impl(&db.lock())
}

#[tauri::command]
pub fn update_project(
    db: State<DbConnection>,
    id: String,
    input: ProjectInput,
) -> AppResult<Project> {
    update_project_impl(&db.lock(), &id, input)
}

#[tauri::command]
pub fn delete_project(db: State<DbConnection>, id: String) -> AppResult<()> {
    set_deleted_impl(&db.lock(), &id, true)
}

#[tauri::command]
pub fn restore_project(db: State<DbConnection>, id: String) -> AppResult<()> {
    set_deleted_impl(&db.lock(), &id, false)
}

#[tauri::command]
pub fn purge_project(db: State<DbConnection>, id: String) -> AppResult<()> {
    purge_project_impl(&db.lock(), &id)
}

#[tauri::command]
pub fn list_trash(db: State<DbConnection>) -> AppResult<Vec<Project>> {
    query_projects(
        &db.lock(),
        "WHERE p.deleted_at IS NOT NULL ORDER BY p.deleted_at DESC",
    )
}

#[tauri::command]
pub fn set_project_status(
    db: State<DbConnection>,
    id: String,
    status: String,
) -> AppResult<Project> {
    set_project_status_impl(&db.lock(), &id, &status)
}

#[tauri::command]
pub fn mark_client_update_sent(db: State<DbConnection>, id: String) -> AppResult<Project> {
    mark_client_update_sent_impl(&db.lock(), &id)
}

#[tauri::command]
pub fn duplicate_project(db: State<DbConnection>, id: String) -> AppResult<Project> {
    duplicate_project_impl(&db.lock(), &id)
}

#[tauri::command]
pub fn project_activity(db: State<DbConnection>, id: String) -> AppResult<Vec<Activity>> {
    activity_impl(&db.lock(), &id)
}

#[tauri::command]
pub fn search(db: State<DbConnection>, query: String) -> AppResult<Vec<SearchResult>> {
    search_impl(&db.lock(), &query)
}

#[tauri::command]
pub fn set_project_tags(
    db: State<DbConnection>,
    id: String,
    tags: Vec<String>,
) -> AppResult<Project> {
    set_tags_impl(&db.lock(), &id, &tags)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::{conn, input, sandbox};

    #[test]
    fn create_derives_prices_history_checklist_and_client() {
        let conn = conn();
        let p = create_project_impl(&conn, input(), None).unwrap();
        assert_eq!(p.upfront_price, 500.0);
        assert_eq!(p.steps_total, 7);
        assert!(p.next_client_update_due_at.is_some());
        let activity = activity_impl(&conn, &p.id).unwrap();
        assert!(activity.iter().any(|a| a.kind == "status"));
        let clients: i64 = conn
            .query_row("SELECT COUNT(*) FROM clients", [], |r| r.get(0))
            .unwrap();
        assert_eq!(clients, 1);
    }

    #[test]
    fn create_rejects_bad_input_without_leaving_rows() {
        let conn = conn();
        let mut bad = input();
        bad.name = "  ".into();
        assert!(create_project_impl(&conn, bad, None).is_err());
        assert!(list_projects_impl(&conn).unwrap().is_empty());
    }

    #[test]
    fn completion_is_stamped_and_cleared_on_reopen() {
        let conn = conn();
        let p = create_project_impl(&conn, input(), None).unwrap();
        let done = set_project_status_impl(&conn, &p.id, "completed").unwrap();
        assert!(done.completed_at.is_some());
        let reopened = set_project_status_impl(&conn, &p.id, "in_progress").unwrap();
        assert!(reopened.completed_at.is_none());
    }

    #[test]
    fn trash_hides_restores_and_purges_files() {
        sandbox();
        let conn = conn();
        let p = create_project_impl(&conn, input(), None).unwrap();
        let dir = crate::db::projects_dir().join(&p.id);
        std::fs::create_dir_all(&dir).unwrap();

        set_deleted_impl(&conn, &p.id, true).unwrap();
        assert!(list_projects_impl(&conn).unwrap().is_empty());
        set_deleted_impl(&conn, &p.id, false).unwrap();
        assert_eq!(list_projects_impl(&conn).unwrap().len(), 1);

        purge_project_impl(&conn, &p.id).unwrap();
        assert!(!dir.exists());
        assert!(purge_project_impl(&conn, "..").is_err());
    }

    #[test]
    fn duplicate_tags_and_search() {
        let conn = conn();
        let p = create_project_impl(&conn, input(), None).unwrap();
        let copy = duplicate_project_impl(&conn, &p.id).unwrap();
        assert_eq!(copy.steps_total, 7);
        let tagged = set_tags_impl(&conn, &p.id, &["mapa".into(), "urgente".into()]).unwrap();
        assert_eq!(tagged.tags.len(), 2);
        assert_eq!(search_impl(&conn, "volcan").unwrap().len(), 2);
        assert!(search_impl(&conn, "100%").unwrap().is_empty());
    }
}
