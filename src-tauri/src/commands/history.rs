use crate::db::models::ProjectStatusHistoryEntry;
use crate::db::DbConnection;
use rusqlite::{params, Row};
use tauri::State;

fn row_to_entry(row: &Row) -> rusqlite::Result<ProjectStatusHistoryEntry> {
    Ok(ProjectStatusHistoryEntry {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        status: row.get("status")?,
        changed_at: row.get("changed_at")?,
    })
}

#[tauri::command]
pub fn list_project_status_history(
    db: State<DbConnection>,
    project_id: String,
) -> Result<Vec<ProjectStatusHistoryEntry>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT * FROM project_status_history WHERE project_id = ?1 ORDER BY changed_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![project_id], row_to_entry)
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}
