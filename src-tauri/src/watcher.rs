//! Emits `projects:changed` whenever the database changes, whoever wrote it
//! (the app or the MCP server).
use rusqlite::Connection;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        // A separate connection: `data_version` moves on commits made by any
        // other connection, including the app's own.
        let conn = match Connection::open(crate::db::db_path()) {
            Ok(conn) => conn,
            Err(e) => {
                tracing::error!("change watcher unavailable: {e}");
                return;
            }
        };
        let version = || {
            conn.query_row("PRAGMA data_version", [], |r| r.get::<_, i64>(0))
                .unwrap_or(0)
        };
        let mut last = version();
        loop {
            std::thread::sleep(Duration::from_millis(1000));
            let current = version();
            if current != last {
                last = current;
                let _ = app.emit("projects:changed", ());
            }
        }
    });
}
