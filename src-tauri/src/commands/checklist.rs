use crate::db::models::ChecklistItem;
use crate::db::DbConnection;
use rusqlite::{params, Connection, Row};
use tauri::State;

fn row_to_item(row: &Row) -> rusqlite::Result<ChecklistItem> {
    Ok(ChecklistItem {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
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

fn list_checklist_items_impl(conn: &Connection, project_id: &str) -> rusqlite::Result<Vec<ChecklistItem>> {
    let mut stmt = conn.prepare(
        "SELECT * FROM project_checklist_items WHERE project_id = ?1 ORDER BY position ASC",
    )?;
    let rows = stmt.query_map(params![project_id], row_to_item)?;
    rows.collect()
}

fn add_checklist_item_impl(
    conn: &Connection,
    project_id: &str,
    label: &str,
) -> rusqlite::Result<ChecklistItem> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let next_position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM project_checklist_items WHERE project_id = ?1",
        params![project_id],
        |row| row.get(0),
    )?;

    conn.execute(
        "INSERT INTO project_checklist_items (id, project_id, label, done, position, created_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5)",
        params![id, project_id, label, next_position, now],
    )?;

    conn.query_row(
        "SELECT * FROM project_checklist_items WHERE id = ?1",
        params![id],
        row_to_item,
    )
}

fn toggle_checklist_item_impl(conn: &Connection, id: &str) -> rusqlite::Result<ChecklistItem> {
    let now = chrono::Utc::now().to_rfc3339();

    let currently_done: bool = conn.query_row(
        "SELECT done FROM project_checklist_items WHERE id = ?1",
        params![id],
        |row| row.get::<_, i64>(0),
    )? != 0;

    let new_done = !currently_done;
    conn.execute(
        "UPDATE project_checklist_items SET done = ?1, completed_at = ?2 WHERE id = ?3",
        params![new_done as i64, if new_done { Some(now) } else { None }, id],
    )?;

    conn.query_row(
        "SELECT * FROM project_checklist_items WHERE id = ?1",
        params![id],
        row_to_item,
    )
}

fn delete_checklist_item_impl(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM project_checklist_items WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn list_checklist_items(
    db: State<DbConnection>,
    project_id: String,
) -> Result<Vec<ChecklistItem>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_checklist_items_impl(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_checklist_item(
    db: State<DbConnection>,
    project_id: String,
    label: String,
) -> Result<ChecklistItem, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    add_checklist_item_impl(&conn, &project_id, &label).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_checklist_item(db: State<DbConnection>, id: String) -> Result<ChecklistItem, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    toggle_checklist_item_impl(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_checklist_item(db: State<DbConnection>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_checklist_item_impl(&conn, &id).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::schema;

    fn setup() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();
        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at
            ) VALUES (
                'p1', 'x', 'y', '', '', 'medium', 'medium',
                'in_progress', 'high', 3, 0.0, 0.0, '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00'
            )",
            [],
        )
        .unwrap();
        conn
    }

    #[test]
    fn add_appends_at_the_next_position() {
        let conn = setup();
        let a = add_checklist_item_impl(&conn, "p1", "Blockout").unwrap();
        let b = add_checklist_item_impl(&conn, "p1", "Texturizado").unwrap();

        assert_eq!(a.position, 0);
        assert_eq!(b.position, 1);
        assert!(!a.done);
    }

    #[test]
    fn toggle_flips_done_and_stamps_completed_at() {
        let conn = setup();
        let item = add_checklist_item_impl(&conn, "p1", "Blockout").unwrap();

        let toggled_on = toggle_checklist_item_impl(&conn, &item.id).unwrap();
        assert!(toggled_on.done);
        assert!(toggled_on.completed_at.is_some());

        let toggled_off = toggle_checklist_item_impl(&conn, &item.id).unwrap();
        assert!(!toggled_off.done);
        assert!(toggled_off.completed_at.is_none());
    }

    #[test]
    fn list_orders_by_position() {
        let conn = setup();
        add_checklist_item_impl(&conn, "p1", "Blockout").unwrap();
        add_checklist_item_impl(&conn, "p1", "Assets").unwrap();

        let items = list_checklist_items_impl(&conn, "p1").unwrap();
        assert_eq!(items.iter().map(|i| i.label.as_str()).collect::<Vec<_>>(), vec!["Blockout", "Assets"]);
    }

    #[test]
    fn delete_removes_the_item() {
        let conn = setup();
        let item = add_checklist_item_impl(&conn, "p1", "Blockout").unwrap();
        delete_checklist_item_impl(&conn, &item.id).unwrap();
        assert_eq!(list_checklist_items_impl(&conn, "p1").unwrap().len(), 0);
    }
}
