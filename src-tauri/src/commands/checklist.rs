use crate::db::models::{ChecklistItem, ChecklistTemplate};
use crate::db::{new_id, now, DbConnection};
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, Row};
use tauri::State;

fn row_to_item(row: &Row) -> rusqlite::Result<ChecklistItem> {
    Ok(ChecklistItem {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        parent_id: row.get("parent_id")?,
        label: row.get("label")?,
        done: row.get::<_, i64>("done")? != 0,
        position: row.get("position")?,
        created_at: row.get("created_at")?,
        completed_at: row.get("completed_at")?,
        description: row.get("description")?,
        due_date: row.get("due_date")?,
        estimate_hours: row.get("estimate_hours")?,
    })
}

fn get_item(conn: &Connection, id: &str) -> AppResult<ChecklistItem> {
    Ok(conn.query_row(
        "SELECT * FROM project_checklist_items WHERE id = ?1",
        params![id],
        row_to_item,
    )?)
}

fn touch(conn: &Connection, project_id: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE projects SET updated_at = ?1 WHERE id = ?2",
        params![now(), project_id],
    )?;
    Ok(())
}

pub fn list_impl(conn: &Connection, project_id: &str) -> AppResult<Vec<ChecklistItem>> {
    let mut stmt = conn.prepare(
        "SELECT * FROM project_checklist_items WHERE project_id = ?1 ORDER BY position, created_at",
    )?;
    let rows = stmt.query_map(params![project_id], row_to_item)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn clean_label(label: &str) -> AppResult<&str> {
    let label = label.trim();
    if label.is_empty() {
        return Err(AppError::Validation("Escribí el nombre del paso.".into()));
    }
    Ok(label)
}

pub fn add_impl(
    conn: &Connection,
    project_id: &str,
    label: &str,
    parent_id: Option<&str>,
) -> AppResult<ChecklistItem> {
    let label = clean_label(label)?;
    let id = new_id();
    conn.execute(
        "INSERT INTO project_checklist_items (id, project_id, parent_id, label, done, position, created_at)
         VALUES (?1, ?2, ?3, ?4, 0,
            (SELECT COALESCE(MAX(position), -1) + 1 FROM project_checklist_items WHERE project_id = ?2), ?5)",
        params![id, project_id, parent_id, label, now()],
    )?;
    touch(conn, project_id)?;
    get_item(conn, &id)
}

fn toggle_impl(conn: &Connection, id: &str) -> AppResult<ChecklistItem> {
    let item = get_item(conn, id)?;
    let done = !item.done;
    let at = done.then(now);
    let tx = conn.unchecked_transaction()?;
    // A parent and its children always agree.
    tx.execute(
        "UPDATE project_checklist_items SET done = ?1, completed_at = ?2
         WHERE id = ?3 OR parent_id = ?3",
        params![done as i64, at, id],
    )?;
    if let Some(parent) = &item.parent_id {
        tx.execute(
            "UPDATE project_checklist_items SET
                done = NOT EXISTS (SELECT 1 FROM project_checklist_items c WHERE c.parent_id = ?1 AND c.done = 0),
                completed_at = CASE WHEN NOT EXISTS
                    (SELECT 1 FROM project_checklist_items c WHERE c.parent_id = ?1 AND c.done = 0)
                    THEN COALESCE(completed_at, ?2) END
             WHERE id = ?1",
            params![parent, now()],
        )?;
    }
    touch(&tx, &item.project_id)?;
    tx.commit()?;
    get_item(conn, id)
}

fn reorder_impl(conn: &Connection, project_id: &str, ids: &[String]) -> AppResult<()> {
    let tx = conn.unchecked_transaction()?;
    for (position, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE project_checklist_items SET position = ?1 WHERE id = ?2 AND project_id = ?3",
            params![position as i64, id, project_id],
        )?;
    }
    touch(&tx, project_id)?;
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn list_checklist_items(
    db: State<DbConnection>,
    project_id: String,
) -> AppResult<Vec<ChecklistItem>> {
    list_impl(&db.lock(), &project_id)
}

#[tauri::command]
pub fn add_checklist_item(
    db: State<DbConnection>,
    project_id: String,
    label: String,
    parent_id: Option<String>,
) -> AppResult<ChecklistItem> {
    add_impl(&db.lock(), &project_id, &label, parent_id.as_deref())
}

#[tauri::command]
pub fn toggle_checklist_item(db: State<DbConnection>, id: String) -> AppResult<ChecklistItem> {
    toggle_impl(&db.lock(), &id)
}

#[tauri::command]
pub fn rename_checklist_item(
    db: State<DbConnection>,
    id: String,
    label: String,
) -> AppResult<ChecklistItem> {
    let conn = db.lock();
    conn.execute(
        "UPDATE project_checklist_items SET label = ?1 WHERE id = ?2",
        params![clean_label(&label)?, id],
    )?;
    get_item(&conn, &id)
}

#[tauri::command]
pub fn reorder_checklist_items(
    db: State<DbConnection>,
    project_id: String,
    ids: Vec<String>,
) -> AppResult<()> {
    reorder_impl(&db.lock(), &project_id, &ids)
}

#[tauri::command]
pub fn delete_checklist_item(db: State<DbConnection>, id: String) -> AppResult<()> {
    db.lock().execute(
        "DELETE FROM project_checklist_items WHERE id = ?1 OR parent_id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn list_templates(db: State<DbConnection>) -> AppResult<Vec<ChecklistTemplate>> {
    let conn = db.lock();
    let mut stmt =
        conn.prepare("SELECT id, name, items FROM checklist_templates ORDER BY rowid")?;
    let rows = stmt.query_map([], |r| {
        Ok(ChecklistTemplate {
            id: r.get(0)?,
            name: r.get(1)?,
            items: serde_json::from_str(&r.get::<_, String>(2)?).unwrap_or_default(),
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn save_template(db: State<DbConnection>, template: ChecklistTemplate) -> AppResult<()> {
    let name = template.name.trim();
    let items: Vec<&str> = template
        .items
        .iter()
        .map(|i| i.trim())
        .filter(|i| !i.is_empty())
        .collect();
    if name.is_empty() || items.is_empty() {
        return Err(AppError::Validation(
            "La plantilla necesita nombre y al menos un paso.".into(),
        ));
    }
    let id = if template.id.is_empty() {
        new_id()
    } else {
        template.id.clone()
    };
    db.lock().execute(
        "INSERT INTO checklist_templates (id, name, items) VALUES (?1, ?2, ?3)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, items = excluded.items",
        params![id, name, serde_json::to_string(&items)?],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_template(db: State<DbConnection>, id: String) -> AppResult<()> {
    db.lock()
        .execute("DELETE FROM checklist_templates WHERE id = ?1", params![id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::{conn, input};

    #[test]
    fn a_pack_creates_nested_steps_and_progress_counts_leaves() {
        let conn = conn();
        let p = crate::commands::projects::create_project_impl(&conn, input(), Some("pack:weapon"))
            .unwrap();
        let steps = list_impl(&conn, &p.id).unwrap();
        let parents: Vec<_> = steps.iter().filter(|s| s.parent_id.is_none()).collect();
        assert_eq!(parents.len(), 7);
        assert!(steps.iter().all(|s| s.estimate_hours.is_some()));
        let leaves = steps
            .iter()
            .filter(|s| !steps.iter().any(|c| c.parent_id.as_deref() == Some(&s.id)))
            .count() as i64;
        assert_eq!(p.steps_total, leaves);

        // Finishing every child finishes the parent; reopening one reopens it.
        let parent = parents[0];
        let children: Vec<_> = steps
            .iter()
            .filter(|s| s.parent_id.as_deref() == Some(&parent.id))
            .collect();
        for child in &children {
            toggle_impl(&conn, &child.id).unwrap();
        }
        let after = list_impl(&conn, &p.id).unwrap();
        assert!(after.iter().find(|s| s.id == parent.id).unwrap().done);
        toggle_impl(&conn, &children[0].id).unwrap();
        let reopened = list_impl(&conn, &p.id).unwrap();
        assert!(!reopened.iter().find(|s| s.id == parent.id).unwrap().done);

        // Completing a parent completes everything under it.
        toggle_impl(&conn, &parent.id).unwrap();
        let all = list_impl(&conn, &p.id).unwrap();
        assert!(all
            .iter()
            .filter(|s| s.parent_id.as_deref() == Some(&parent.id))
            .all(|s| s.done));
    }

    #[test]
    fn add_toggle_and_reorder() {
        let conn = conn();
        let p = crate::commands::projects::create_project_impl(&conn, input(), None).unwrap();
        let added = add_impl(&conn, &p.id, " Extra ", None).unwrap();
        assert_eq!((added.label.as_str(), added.position), ("Extra", 7));
        assert!(toggle_impl(&conn, &added.id)
            .unwrap()
            .completed_at
            .is_some());
        let mut ids: Vec<String> = list_impl(&conn, &p.id)
            .unwrap()
            .into_iter()
            .map(|i| i.id)
            .collect();
        ids.reverse();
        reorder_impl(&conn, &p.id, &ids).unwrap();
        assert_eq!(list_impl(&conn, &p.id).unwrap()[0].id, added.id);
        assert!(add_impl(&conn, &p.id, "  ", None).is_err());
    }
}
