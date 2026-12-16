pub mod models;
pub mod schema;

use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};
use tauri::{AppHandle, Manager};

/// Managed Tauri state wrapping the single SQLite connection, shared between
/// commands and the background scheduler.
pub struct DbConnection(pub Mutex<Connection>);

impl DbConnection {
    /// A panic while holding the lock leaves SQLite itself consistent (open
    /// transactions roll back on drop), so a poisoned mutex is still usable.
    pub fn lock(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// WAL lets the MCP server read and write while the app is open; the busy
/// timeout makes the second writer wait instead of failing.
pub fn configure(conn: &Connection) -> rusqlite::Result<()> {
    conn.busy_timeout(std::time::Duration::from_millis(5000))?;
    conn.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(()))?;
    conn.execute_batch("PRAGMA foreign_keys = ON;")
}

pub fn open_and_migrate() -> AppResult<Connection> {
    let path = db_path();
    let existed = path.exists();
    let conn = Connection::open(&path)?;
    if existed {
        repair_if_damaged(&conn, &path, &backups_dir())?;
    }
    configure(&conn)?;
    if existed {
        snapshot_before_migration(&conn)?;
    }
    schema::migrate(&conn)?;
    Ok(conn)
}

fn is_healthy(conn: &Connection) -> bool {
    conn.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
        .is_ok_and(|result| result == "ok")
}

/// A damaged index made the app close on startup. Indexes can be rebuilt from
/// the tables, so keep a copy of the damaged files and rebuild them.
fn repair_if_damaged(conn: &Connection, path: &Path, backups: &Path) -> AppResult<()> {
    conn.busy_timeout(std::time::Duration::from_millis(5000))?;
    if is_healthy(conn) {
        return Ok(());
    }
    std::fs::create_dir_all(backups)?;
    let copy = backups.join(format!(
        "damaged-{}.db",
        chrono::Local::now().format("%Y%m%d-%H%M%S")
    ));
    std::fs::copy(path, &copy)?;
    let wal = path.with_extension("db-wal");
    if wal.exists() {
        std::fs::copy(wal, copy.with_extension("db-wal"))?;
    }
    conn.execute_batch("REINDEX; VACUUM;")?;
    if !is_healthy(conn) {
        return Err(AppError::Validation(
            "La base de datos sigue dañada después de repararla.".into(),
        ));
    }
    tracing::warn!("database repaired, damaged copy at {}", copy.display());
    Ok(())
}

/// Migrations rewrite real data, so keep a copy of the database first.
fn snapshot_before_migration(conn: &Connection) -> AppResult<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version == 0 || version >= schema::SCHEMA_VERSION {
        return Ok(());
    }
    std::fs::create_dir_all(backups_dir())?;
    let target = backups_dir().join(format!(
        "pre-migration-v{version}-{}.db",
        chrono::Local::now().format("%Y%m%d-%H%M%S")
    ));
    conn.execute("VACUUM INTO ?1", params![target.to_string_lossy()])?;
    Ok(())
}

static APP_ROOT: OnceLock<PathBuf> = OnceLock::new();

/// Root storage directory: Tauri's per-app data dir. The asset protocol scope
/// in tauri.conf.json (`$APPDATA/**`) relies on this being the same directory.
pub fn init_app_root(app: &AppHandle) -> AppResult<()> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Validation(e.to_string()))?;
    let _ = APP_ROOT.set(dir);
    Ok(())
}

// Test-only seam: command tests need their own filesystem sandbox. A
// thread-local so parallel tests don't race over one global.
#[cfg(test)]
thread_local! {
    static TEST_APP_ROOT: std::cell::RefCell<Option<PathBuf>> = const { std::cell::RefCell::new(None) };
}

#[cfg(test)]
pub fn init_app_root_for_test(dir: PathBuf) {
    TEST_APP_ROOT.with(|cell| *cell.borrow_mut() = Some(dir));
}

pub fn app_root_dir() -> PathBuf {
    #[cfg(test)]
    {
        if let Some(dir) = TEST_APP_ROOT.with(|cell| cell.borrow().clone()) {
            return dir;
        }
    }
    APP_ROOT
        .get()
        .cloned()
        .unwrap_or_else(|| PathBuf::from("."))
}

pub fn db_path() -> PathBuf {
    app_root_dir().join("data.db")
}

pub fn projects_dir() -> PathBuf {
    app_root_dir().join("projects")
}

pub fn backups_dir() -> PathBuf {
    app_root_dir().join("backups")
}

pub fn logs_dir() -> PathBuf {
    app_root_dir().join("logs")
}

pub fn init_app_data_dirs() -> std::io::Result<()> {
    for dir in [app_root_dir(), projects_dir(), backups_dir(), logs_dir()] {
        std::fs::create_dir_all(dir)?;
    }
    Ok(())
}

/// Stored file paths are relative to the data dir (`projects/<id>/...`) so a
/// backup restored on another PC still finds them. Older rows are absolute.
pub fn to_relative(path: &str) -> String {
    let normalized = path.replace('\\', "/");
    match normalized.rfind("projects/") {
        Some(i) => normalized[i..].to_string(),
        None => normalized,
    }
}

pub fn to_absolute(path: &str) -> String {
    if Path::new(path).is_absolute() {
        return path.to_string();
    }
    path.split('/')
        .fold(app_root_dir(), |acc, part| acc.join(part))
        .to_string_lossy()
        .into_owned()
}

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn read_setting(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |r| r.get(0),
    )
    .ok()
}

pub fn write_setting(conn: &Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

/// `last_client_update_at + interval_days`, in RFC3339.
pub fn compute_next_client_update_due_at(
    last_client_update_at: Option<&str>,
    interval_days: i64,
) -> Option<String> {
    let last = chrono::DateTime::parse_from_rfc3339(last_client_update_at?).ok()?;
    Some((last + chrono::Duration::days(interval_days)).to_rfc3339())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn next_due_date_adds_interval_days_to_last_update() {
        assert_eq!(compute_next_client_update_due_at(None, 3), None);
        let due = compute_next_client_update_due_at(Some("2026-01-01T00:00:00+00:00"), 3).unwrap();
        assert_eq!(due, "2026-01-04T00:00:00+00:00");
    }

    #[test]
    fn damaged_index_is_rebuilt_and_the_original_is_kept() {
        let dir = std::env::temp_dir().join(format!("kanmi-repair-{}", new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("data.db");
        let conn = Connection::open(&path).unwrap();
        // Point the index at another column without rebuilding it.
        conn.execute_batch(
            "CREATE TABLE t (a, b);
             CREATE INDEX i ON t (a);
             INSERT INTO t VALUES (1, 2), (3, 4);
             PRAGMA writable_schema = ON;
             UPDATE sqlite_master SET sql = 'CREATE INDEX i ON t (b)' WHERE name = 'i';",
        )
        .unwrap();
        drop(conn);
        let conn = Connection::open(&path).unwrap();
        assert!(!is_healthy(&conn));

        repair_if_damaged(&conn, &path, &dir.join("backups")).unwrap();

        assert!(is_healthy(&conn));
        let rows: i64 = conn
            .query_row("SELECT count(*) FROM t", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rows, 2);
        assert_eq!(std::fs::read_dir(dir.join("backups")).unwrap().count(), 1);
        drop(conn);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn absolute_reference_paths_become_relative() {
        assert_eq!(
            to_relative(r"C:\Users\x\AppData\Roaming\app\projects\p1\references\a.png"),
            "projects/p1/references/a.png"
        );
    }
}
