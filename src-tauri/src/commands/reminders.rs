use crate::db::models::ReminderLogEntry;
use crate::db::DbConnection;
use crate::reminders::ReminderState;
use rusqlite::{params, Row};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, State};

fn row_to_entry(row: &Row) -> rusqlite::Result<ReminderLogEntry> {
    Ok(ReminderLogEntry {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        kind: row.get("type")?,
        triggered_at: row.get("triggered_at")?,
        acknowledged_at: row.get("acknowledged_at")?,
    })
}

#[tauri::command]
pub fn log_reminder_triggered(
    db: State<DbConnection>,
    project_id: Option<String>,
    kind: String,
) -> Result<ReminderLogEntry, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO reminders_log (id, project_id, type, triggered_at, acknowledged_at)
         VALUES (?1, ?2, ?3, ?4, NULL)",
        params![id, project_id, kind, now],
    )
    .map_err(|e| e.to_string())?;

    conn.query_row(
        "SELECT * FROM reminders_log WHERE id = ?1",
        params![id],
        row_to_entry,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn acknowledge_reminder(db: State<DbConnection>, id: String) -> Result<ReminderLogEntry, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE reminders_log SET acknowledged_at = ?1 WHERE id = ?2",
        params![now, id],
    )
    .map_err(|e| e.to_string())?;

    conn.query_row(
        "SELECT * FROM reminders_log WHERE id = ?1",
        params![id],
        row_to_entry,
    )
    .map_err(|e| e.to_string())
}

/// Stops the alarm sound (if any) and stamps `acknowledged_at` on the
/// currently-ringing hourly reminder, if there is one. Called from the
/// "Ya lo vi" button on the persistent reminder modal.
#[tauri::command]
pub fn acknowledge_active_reminder(
    db: State<DbConnection>,
    reminder_state: State<ReminderState>,
) -> Result<(), String> {
    reminder_state.should_play.store(false, Ordering::SeqCst);

    let id = reminder_state
        .active_id
        .lock()
        .map_err(|e| e.to_string())?
        .take();

    if let Some(id) = id {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE reminders_log SET acknowledged_at = ?1 WHERE id = ?2",
            params![now, id],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

/// Called when a Modo Enfoque session finishes — fires the same
/// persistent-until-acknowledged alarm as the hourly reminder.
#[tauri::command]
pub fn complete_focus_session(app: AppHandle) {
    crate::reminders::fire_focus_session_complete(&app);
}

#[tauri::command]
pub fn list_reminders_log(
    db: State<DbConnection>,
    limit: Option<i64>,
) -> Result<Vec<ReminderLogEntry>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let limit = limit.unwrap_or(200);
    let mut stmt = conn
        .prepare("SELECT * FROM reminders_log ORDER BY triggered_at DESC LIMIT ?1")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![limit], row_to_entry)
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}
