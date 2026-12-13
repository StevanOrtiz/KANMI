use crate::db::models::QuickCapture;
use crate::db::DbConnection;
use rusqlite::{params, Connection, Row};
use tauri::State;

fn row_to_capture(row: &Row) -> rusqlite::Result<QuickCapture> {
    Ok(QuickCapture {
        id: row.get("id")?,
        text: row.get("text")?,
        created_at: row.get("created_at")?,
        project_id: row.get("project_id")?,
        resolved_at: row.get("resolved_at")?,
    })
}

fn add_quick_capture_impl(conn: &Connection, text: &str) -> rusqlite::Result<QuickCapture> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO quick_captures (id, text, created_at, project_id, resolved_at)
         VALUES (?1, ?2, ?3, NULL, NULL)",
        params![id, text, now],
    )?;
    conn.query_row("SELECT * FROM quick_captures WHERE id = ?1", params![id], row_to_capture)
}

fn list_quick_captures_impl(conn: &Connection, include_resolved: bool) -> rusqlite::Result<Vec<QuickCapture>> {
    let sql = if include_resolved {
        "SELECT * FROM quick_captures ORDER BY created_at DESC"
    } else {
        "SELECT * FROM quick_captures WHERE resolved_at IS NULL ORDER BY created_at DESC"
    };
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map([], row_to_capture)?;
    rows.collect()
}

fn classify_quick_capture_impl(
    conn: &Connection,
    id: &str,
    project_id: &str,
) -> rusqlite::Result<QuickCapture> {
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE quick_captures SET project_id = ?1, resolved_at = ?2 WHERE id = ?3",
        params![project_id, now, id],
    )?;
    conn.query_row("SELECT * FROM quick_captures WHERE id = ?1", params![id], row_to_capture)
}

fn dismiss_quick_capture_impl(conn: &Connection, id: &str) -> rusqlite::Result<QuickCapture> {
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE quick_captures SET resolved_at = ?1 WHERE id = ?2",
        params![now, id],
    )?;
    conn.query_row("SELECT * FROM quick_captures WHERE id = ?1", params![id], row_to_capture)
}

#[tauri::command]
pub fn add_quick_capture(db: State<DbConnection>, text: String) -> Result<QuickCapture, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    add_quick_capture_impl(&conn, &text).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_quick_captures(
    db: State<DbConnection>,
    include_resolved: Option<bool>,
) -> Result<Vec<QuickCapture>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_quick_captures_impl(&conn, include_resolved.unwrap_or(false)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn classify_quick_capture(
    db: State<DbConnection>,
    id: String,
    project_id: String,
) -> Result<QuickCapture, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    classify_quick_capture_impl(&conn, &id, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dismiss_quick_capture(db: State<DbConnection>, id: String) -> Result<QuickCapture, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    dismiss_quick_capture_impl(&conn, &id).map_err(|e| e.to_string())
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

    #[test]
    fn add_then_list_returns_unresolved_only_by_default() {
        let conn = setup();
        add_quick_capture_impl(&conn, "idea suelta").unwrap();
        let list = list_quick_captures_impl(&conn, false).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].text, "idea suelta");
        assert!(list[0].resolved_at.is_none());
    }

    #[test]
    fn classify_links_to_a_project_and_resolves_it() {
        let conn = setup();
        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at
            ) VALUES ('p1', 'x', 'y', '', '', 'medium', 'medium', 'in_progress', 'high', 3, 0.0, 0.0,
                '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00')",
            [],
        )
        .unwrap();
        let capture = add_quick_capture_impl(&conn, "textura rara en el árbol").unwrap();

        let classified = classify_quick_capture_impl(&conn, &capture.id, "p1").unwrap();
        assert_eq!(classified.project_id.as_deref(), Some("p1"));
        assert!(classified.resolved_at.is_some());

        assert_eq!(list_quick_captures_impl(&conn, false).unwrap().len(), 0);
        assert_eq!(list_quick_captures_impl(&conn, true).unwrap().len(), 1);
    }

    #[test]
    fn dismiss_resolves_without_linking_a_project() {
        let conn = setup();
        let capture = add_quick_capture_impl(&conn, "nah, no importa").unwrap();
        let dismissed = dismiss_quick_capture_impl(&conn, &capture.id).unwrap();
        assert!(dismissed.project_id.is_none());
        assert!(dismissed.resolved_at.is_some());
    }
}
