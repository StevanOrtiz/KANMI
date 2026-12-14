use crate::db::models::AppInfo;
use crate::db::{logs_dir, read_setting, write_setting, DbConnection};
use crate::error::{AppError, AppResult};
use crate::startup::{self, ShortcutStatus};
use std::collections::HashMap;
use std::io::Write;
use tauri::Manager;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn set_setting(
    app: AppHandle,
    db: State<DbConnection>,
    key: String,
    value: String,
) -> AppResult<()> {
    write_setting(&db.lock(), &key, &value)?;
    if key == "general.locale" {
        if let Some(menu) = app.try_state::<crate::i18n::TrayMenu>() {
            menu.translate(crate::i18n::is_english(&value));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_all_settings(db: State<DbConnection>) -> AppResult<HashMap<String, String>> {
    let conn = db.lock();
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn app_info(
    app: AppHandle,
    db: State<DbConnection>,
    shortcut: State<ShortcutStatus>,
) -> AppInfo {
    let conn = db.lock();
    AppInfo {
        version: app.package_info().version.to_string(),
        shortcut: startup::shortcut_setting(&conn),
        shortcut_error: shortcut.error(),
        autostart: read_setting(&conn, startup::AUTOSTART_KEY).as_deref() == Some("true"),
    }
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, db: State<DbConnection>, enabled: bool) -> AppResult<()> {
    startup::apply_autostart(&app, enabled)?;
    write_setting(&db.lock(), startup::AUTOSTART_KEY, &enabled.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn set_shortcut(app: AppHandle, db: State<DbConnection>, shortcut: String) -> AppResult<()> {
    let previous = startup::shortcut_setting(&db.lock());
    if let Err(message) = startup::register_shortcut(&app, &shortcut) {
        // Keep the old one working.
        let _ = startup::register_shortcut(&app, &previous);
        return Err(AppError::Conflict(message));
    }
    write_setting(&db.lock(), startup::SHORTCUT_KEY, &shortcut)?;
    Ok(())
}

#[tauri::command]
pub fn open_logs_folder() -> AppResult<()> {
    std::fs::create_dir_all(logs_dir())?;
    std::process::Command::new("explorer")
        .arg(logs_dir())
        .spawn()?;
    Ok(())
}

/// Frontend crashes go to their own log file.
#[tauri::command]
pub fn log_error(message: String) -> AppResult<()> {
    std::fs::create_dir_all(logs_dir())?;
    let path = logs_dir().join("ui.log");
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > 1_000_000) {
        std::fs::rename(&path, logs_dir().join("ui.old.log"))?;
    }
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    let message: String = message.chars().take(4000).collect();
    writeln!(file, "{} {message}", crate::db::now())?;
    Ok(())
}
