//! Things that depend on user preferences and must never stop the app from
//! opening: the global shortcut, autostart and logging.
use crate::db::{logs_dir, read_setting};
use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::GlobalShortcutExt;

pub const SHORTCUT_KEY: &str = "shortcuts.quick_capture";
pub const DEFAULT_SHORTCUT: &str = "Ctrl+Shift+Space";
pub const AUTOSTART_KEY: &str = "general.autostart";

/// Why the global shortcut isn't active, if it isn't.
#[derive(Default)]
pub struct ShortcutStatus(Mutex<Option<String>>);

impl ShortcutStatus {
    pub fn error(&self) -> Option<String> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

pub fn shortcut_setting(conn: &Connection) -> String {
    read_setting(conn, SHORTCUT_KEY).unwrap_or_else(|| DEFAULT_SHORTCUT.into())
}

/// Replaces the registered quick-capture shortcut. Another program owning the
/// combination is recorded and reported, not fatal.
pub fn register_shortcut(app: &AppHandle, shortcut: &str) -> Result<(), String> {
    let manager = app.global_shortcut();
    let result = manager
        .unregister_all()
        .and_then(|_| manager.register(shortcut))
        .map_err(|e| format!("No se pudo activar el atajo {shortcut}: {e}"));
    if let Err(message) = &result {
        tracing::warn!("{message}");
    }
    let status = app.state::<ShortcutStatus>();
    *status.0.lock().unwrap_or_else(|e| e.into_inner()) = result.clone().err();
    result
}

pub fn apply_autostart(app: &AppHandle, enabled: bool) -> AppResult<()> {
    let launcher = app.autolaunch();
    let result = if enabled {
        launcher.enable()
    } else if launcher.is_enabled().unwrap_or(false) {
        launcher.disable()
    } else {
        Ok(())
    };
    result.map_err(|e| AppError::Validation(format!("No se pudo cambiar el arranque: {e}")))
}

/// Daily rotating log in `logs/`, keeping a week.
pub fn init_logging() {
    let appender = tracing_appender::rolling::Builder::new()
        .rotation(tracing_appender::rolling::Rotation::DAILY)
        .filename_prefix("app")
        .filename_suffix("log")
        .max_log_files(7)
        .build(logs_dir());
    if let Ok(appender) = appender {
        let _ = tracing_subscriber::fmt()
            .with_writer(Mutex::new(appender))
            .with_ansi(false)
            .try_init();
    }
}
