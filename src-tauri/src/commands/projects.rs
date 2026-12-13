use crate::db::models::{Project, ProjectInput};
use crate::db::schema::DEFAULT_CHECKLIST_TEMPLATE;
use crate::db::{compute_next_client_update_due_at, compute_upfront_price, DbConnection};
use rusqlite::{params, Connection, Row};
use tauri::State;

fn row_to_project(row: &Row) -> rusqlite::Result<Project> {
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
        estimated_delivery_date: row.get("estimated_delivery_date")?,
        short_description: row.get("short_description")?,
        client_contact: row.get("client_contact")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        completed_at: row.get("completed_at")?,
        last_client_update_at: row.get("last_client_update_at")?,
        next_client_update_due_at: row.get("next_client_update_due_at")?,
    })
}

fn create_project_impl(conn: &Connection, input: ProjectInput) -> rusqlite::Result<Project> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let upfront_price = compute_upfront_price(input.total_price);
    // The update clock starts at creation, so the first "vencido" check
    // has something to count from without requiring a manual update first.
    let last_client_update_at = now.clone();
    let next_due = compute_next_client_update_due_at(
        Some(&last_client_update_at),
        input.client_update_interval_days,
    );

    conn.execute(
        "INSERT INTO projects (
            id, name, client, map_type, visual_style, size, difficulty, status, priority,
            client_update_interval_days, total_price, upfront_price, estimated_delivery_date,
            short_description, client_contact, created_at, updated_at, completed_at,
            last_client_update_at, next_client_update_due_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, NULL, ?18, ?19
        )",
        params![
            id,
            input.name,
            input.client,
            input.map_type,
            input.visual_style,
            input.size,
            input.difficulty,
            input.status,
            input.priority,
            input.client_update_interval_days,
            input.total_price,
            upfront_price,
            input.estimated_delivery_date,
            input.short_description,
            input.client_contact,
            now,
            now,
            last_client_update_at,
            next_due,
        ],
    )?;

    for (position, label) in DEFAULT_CHECKLIST_TEMPLATE.iter().enumerate() {
        conn.execute(
            "INSERT INTO project_checklist_items (id, project_id, label, done, position, created_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5)",
            params![uuid::Uuid::new_v4().to_string(), id, label, position as i64, now],
        )?;
    }

    conn.query_row("SELECT * FROM projects WHERE id = ?1", params![id], row_to_project)
}

fn get_project_impl(conn: &Connection, id: &str) -> rusqlite::Result<Option<Project>> {
    match conn.query_row("SELECT * FROM projects WHERE id = ?1", params![id], row_to_project) {
        Ok(project) => Ok(Some(project)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}

fn list_projects_impl(conn: &Connection) -> rusqlite::Result<Vec<Project>> {
    let mut stmt = conn.prepare("SELECT * FROM projects ORDER BY created_at DESC")?;
    let rows = stmt.query_map([], row_to_project)?;
    rows.collect()
}

/// Stamps `completed_at` (once) and logs a `project_status_history` row.
/// Shared by every path that can change a project's status — the full edit
/// form and the dedicated status-only commands alike — so the history and
/// archive behavior stay consistent no matter which UI triggered it.
fn apply_status_change(conn: &Connection, id: &str, status: &str, now: &str) -> rusqlite::Result<()> {
    if status == "completed" {
        conn.execute(
            "UPDATE projects SET completed_at = ?1 WHERE id = ?2 AND completed_at IS NULL",
            params![now, id],
        )?;
    } else {
        // Reopening clears completed_at so a later re-completion (and the
        // delivery-time analytics that read it) reflect the new date, not
        // whatever the project's first completion happened to be.
        conn.execute(
            "UPDATE projects SET completed_at = NULL WHERE id = ?1",
            params![id],
        )?;
    }

    conn.execute(
        "INSERT INTO project_status_history (id, project_id, status, changed_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![uuid::Uuid::new_v4().to_string(), id, status, now],
    )?;
    Ok(())
}

fn update_project_impl(
    conn: &Connection,
    id: &str,
    input: ProjectInput,
) -> rusqlite::Result<Project> {
    let now = chrono::Utc::now().to_rfc3339();
    let upfront_price = compute_upfront_price(input.total_price);

    let (last_client_update_at, previous_status): (Option<String>, String) = conn.query_row(
        "SELECT last_client_update_at, status FROM projects WHERE id = ?1",
        params![id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let next_due = compute_next_client_update_due_at(
        last_client_update_at.as_deref(),
        input.client_update_interval_days,
    );

    conn.execute(
        "UPDATE projects SET
            name = ?1, client = ?2, map_type = ?3, visual_style = ?4, size = ?5,
            difficulty = ?6, status = ?7, priority = ?8, client_update_interval_days = ?9,
            total_price = ?10, upfront_price = ?11, estimated_delivery_date = ?12,
            short_description = ?13, client_contact = ?14, updated_at = ?15,
            next_client_update_due_at = ?16
        WHERE id = ?17",
        params![
            input.name,
            input.client,
            input.map_type,
            input.visual_style,
            input.size,
            input.difficulty,
            input.status,
            input.priority,
            input.client_update_interval_days,
            input.total_price,
            upfront_price,
            input.estimated_delivery_date,
            input.short_description,
            input.client_contact,
            now,
            next_due,
            id,
        ],
    )?;

    if input.status != previous_status {
        apply_status_change(conn, id, &input.status, &now)?;
    }

    conn.query_row("SELECT * FROM projects WHERE id = ?1", params![id], row_to_project)
}

fn delete_project_impl(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM projects WHERE id = ?1", params![id])?;
    Ok(())
}

fn set_project_status_impl(conn: &Connection, id: &str, status: &str) -> rusqlite::Result<Project> {
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE projects SET status = ?1, updated_at = ?2 WHERE id = ?3",
        params![status, now, id],
    )?;

    apply_status_change(conn, id, status, &now)?;

    conn.query_row("SELECT * FROM projects WHERE id = ?1", params![id], row_to_project)
}

fn mark_client_update_sent_impl(conn: &Connection, id: &str) -> rusqlite::Result<Project> {
    let now = chrono::Utc::now().to_rfc3339();

    let interval_days: i64 = conn.query_row(
        "SELECT client_update_interval_days FROM projects WHERE id = ?1",
        params![id],
        |row| row.get(0),
    )?;
    let next_due = compute_next_client_update_due_at(Some(&now), interval_days);

    conn.execute(
        "UPDATE projects SET last_client_update_at = ?1, next_client_update_due_at = ?2, updated_at = ?3
         WHERE id = ?4",
        params![now, next_due, now, id],
    )?;

    // Logged (already acknowledged) so the weekly check-in streak on the
    // dashboard can be derived from reminders_log instead of a separate table.
    conn.execute(
        "INSERT INTO reminders_log (id, project_id, type, triggered_at, acknowledged_at)
         VALUES (?1, ?2, 'client_update_sent', ?3, ?3)",
        params![uuid::Uuid::new_v4().to_string(), id, now],
    )?;

    conn.query_row("SELECT * FROM projects WHERE id = ?1", params![id], row_to_project)
}

#[tauri::command]
pub fn create_project(db: State<DbConnection>, input: ProjectInput) -> Result<Project, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    create_project_impl(&conn, input).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_project(db: State<DbConnection>, id: String) -> Result<Option<Project>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    get_project_impl(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_projects(db: State<DbConnection>) -> Result<Vec<Project>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_projects_impl(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_project(
    db: State<DbConnection>,
    id: String,
    input: ProjectInput,
) -> Result<Project, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    update_project_impl(&conn, &id, input).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_project(db: State<DbConnection>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_project_impl(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_project_status(
    db: State<DbConnection>,
    id: String,
    status: String,
) -> Result<Project, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    set_project_status_impl(&conn, &id, &status).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn mark_client_update_sent(db: State<DbConnection>, id: String) -> Result<Project, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    mark_client_update_sent_impl(&conn, &id).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::schema;

    fn setup() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();
        conn
    }

    fn sample_input() -> ProjectInput {
        ProjectInput {
            name: "Isla Volcanica".into(),
            client: "ClienteX".into(),
            map_type: "Roblox map".into(),
            visual_style: "low-poly".into(),
            size: "medium".into(),
            difficulty: "medium".into(),
            status: "in_progress".into(),
            priority: "high".into(),
            client_update_interval_days: 3,
            total_price: 1000.0,
            estimated_delivery_date: None,
            short_description: Some("Prueba".into()),
            client_contact: None,
        }
    }

    #[test]
    fn create_computes_upfront_price_and_next_due_date() {
        let conn = setup();
        let project = create_project_impl(&conn, sample_input()).unwrap();

        assert_eq!(project.upfront_price, 500.0);
        assert!(project.last_client_update_at.is_some());
        assert!(project.next_client_update_due_at.is_some());

        // next due = last update + 3 days
        let last = chrono::DateTime::parse_from_rfc3339(
            project.last_client_update_at.as_deref().unwrap(),
        )
        .unwrap();
        let due = chrono::DateTime::parse_from_rfc3339(
            project.next_client_update_due_at.as_deref().unwrap(),
        )
        .unwrap();
        assert_eq!((due - last).num_days(), 3);
    }

    #[test]
    fn create_seeds_the_default_checklist_template() {
        let conn = setup();
        let project = create_project_impl(&conn, sample_input()).unwrap();

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM project_checklist_items WHERE project_id = ?1",
                params![project.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, DEFAULT_CHECKLIST_TEMPLATE.len() as i64);

        let first_label: String = conn
            .query_row(
                "SELECT label FROM project_checklist_items WHERE project_id = ?1 ORDER BY position ASC LIMIT 1",
                params![project.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(first_label, DEFAULT_CHECKLIST_TEMPLATE[0]);
    }

    #[test]
    fn update_recomputes_upfront_price_from_new_total() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();

        let mut input = sample_input();
        input.total_price = 250.0;
        let updated = update_project_impl(&conn, &created.id, input).unwrap();

        assert_eq!(updated.upfront_price, 125.0);
    }

    #[test]
    fn update_logs_history_and_stamps_completed_at_when_status_changes_via_the_form() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();

        let mut input = sample_input();
        input.status = "completed".into();
        let updated = update_project_impl(&conn, &created.id, input).unwrap();

        assert_eq!(updated.status, "completed");
        assert!(updated.completed_at.is_some());

        let history_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM project_status_history WHERE project_id = ?1",
                params![created.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(history_count, 1);
    }

    #[test]
    fn update_does_not_log_history_when_status_is_unchanged() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();

        let mut input = sample_input();
        input.total_price = 999.0; // change something else, status stays the same
        update_project_impl(&conn, &created.id, input).unwrap();

        let history_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM project_status_history WHERE project_id = ?1",
                params![created.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(history_count, 0);
    }

    #[test]
    fn mark_client_update_sent_resets_the_due_date() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();
        let first_due = created.next_client_update_due_at.clone();

        std::thread::sleep(std::time::Duration::from_millis(10));
        let updated = mark_client_update_sent_impl(&conn, &created.id).unwrap();

        assert_ne!(updated.next_client_update_due_at, first_due);
        assert_ne!(updated.last_client_update_at, created.last_client_update_at);

        let logged: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM reminders_log WHERE project_id = ?1 AND type = 'client_update_sent'",
                params![created.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(logged, 1);
    }

    #[test]
    fn set_status_records_history_and_stamps_completed_at() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();

        let updated = set_project_status_impl(&conn, &created.id, "completed").unwrap();
        assert_eq!(updated.status, "completed");
        assert!(updated.completed_at.is_some());

        let history_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM project_status_history WHERE project_id = ?1",
                params![created.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(history_count, 1);
    }

    #[test]
    fn reopening_a_completed_project_clears_completed_at() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();
        let completed = set_project_status_impl(&conn, &created.id, "completed").unwrap();
        assert!(completed.completed_at.is_some());

        let reopened = set_project_status_impl(&conn, &created.id, "in_progress").unwrap();
        assert!(reopened.completed_at.is_none());

        // Re-completing stamps a fresh completed_at rather than staying null.
        let recompleted = set_project_status_impl(&conn, &created.id, "completed").unwrap();
        assert!(recompleted.completed_at.is_some());
    }

    #[test]
    fn list_and_delete_round_trip() {
        let conn = setup();
        let created = create_project_impl(&conn, sample_input()).unwrap();

        assert_eq!(list_projects_impl(&conn).unwrap().len(), 1);
        assert!(get_project_impl(&conn, &created.id).unwrap().is_some());

        delete_project_impl(&conn, &created.id).unwrap();

        assert_eq!(list_projects_impl(&conn).unwrap().len(), 0);
        assert!(get_project_impl(&conn, &created.id).unwrap().is_none());
    }
}
