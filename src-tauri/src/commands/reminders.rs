use crate::db::DbConnection;
use crate::error::AppResult;
use crate::reminders::ReminderState;
use rusqlite::params;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, State};

/// Stops the alarm and stamps the ringing reminder as seen.
#[tauri::command]
pub fn acknowledge_active_reminder(
    db: State<DbConnection>,
    reminder: State<ReminderState>,
) -> AppResult<()> {
    reminder.should_play.store(false, Ordering::SeqCst);
    if let Some(id) = reminder.take_active() {
        db.lock().execute(
            "UPDATE reminders_log SET acknowledged_at = ?1 WHERE id = ?2",
            params![crate::db::now(), id],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn complete_focus_session(app: AppHandle) {
    crate::reminders::fire_focus_session_complete(&app);
}
