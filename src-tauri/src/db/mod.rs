pub mod models;
pub mod schema;

use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

/// Managed Tauri state wrapping the single SQLite connection.
/// Shared between frontend-invoked commands and the background reminder
/// scheduler (Fase 6), which is why access goes through a `Mutex` rather
/// than tauri-plugin-sql's own pool.
pub struct DbConnection(pub Mutex<Connection>);

pub fn open_and_migrate() -> rusqlite::Result<Connection> {
    let conn = Connection::open(db_path())?;
    schema::migrate(&conn)?;
    Ok(conn)
}

/// `total_price * 50%`, rounded to cents.
pub fn compute_upfront_price(total_price: f64) -> f64 {
    (total_price * 0.5 * 100.0).round() / 100.0
}

/// `last_client_update_at + interval_days`, in RFC3339. `None` when there is
/// no update yet to count from (freshly created project).
pub fn compute_next_client_update_due_at(
    last_client_update_at: Option<&str>,
    interval_days: i64,
) -> Option<String> {
    let last = last_client_update_at?;
    let last_dt = chrono::DateTime::parse_from_rfc3339(last).ok()?;
    Some((last_dt + chrono::Duration::days(interval_days)).to_rfc3339())
}

/// Root storage directory: Tauri's per-app data dir (%APPDATA%/<identifier>
/// on Windows). Resolved once at startup via `init_app_root` and cached here
/// so free functions like `projects_dir()` don't need an `AppHandle` — the
/// asset protocol scope in tauri.conf.json ($APPDATA/**) relies on this being
/// the same directory Tauri itself resolves for `$APPDATA`.
static APP_ROOT: OnceLock<PathBuf> = OnceLock::new();

pub fn init_app_root(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    let _ = APP_ROOT.set(dir);
    Ok(())
}

// Test-only seam: real usage always goes through `init_app_root` with a
// live `AppHandle`, but command tests need a filesystem sandbox instead.
// A thread-local (rather than reusing the process-global `APP_ROOT`) so
// each `#[test]` — cargo runs each on its own thread — gets a truly
// isolated root instead of racing every other test for who sets the
// once-only global first.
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
        .expect("init_app_root must run before app_root_dir is used")
        .clone()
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

pub fn init_app_data_dirs(_app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    std::fs::create_dir_all(app_root_dir())?;
    std::fs::create_dir_all(projects_dir())?;
    std::fs::create_dir_all(backups_dir())?;
    std::fs::create_dir_all(logs_dir())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upfront_price_is_half_the_total_rounded_to_cents() {
        assert_eq!(compute_upfront_price(1000.0), 500.0);
        assert_eq!(compute_upfront_price(99.99), 50.0);
        assert_eq!(compute_upfront_price(0.0), 0.0);
    }

    #[test]
    fn next_due_date_is_none_without_a_prior_update() {
        assert_eq!(compute_next_client_update_due_at(None, 3), None);
    }

    #[test]
    fn next_due_date_adds_interval_days_to_last_update() {
        let last = "2026-01-01T00:00:00+00:00";
        let due = compute_next_client_update_due_at(Some(last), 3).unwrap();
        assert_eq!(due, "2026-01-04T00:00:00+00:00");
    }

    #[test]
    fn schema_migrates_and_enforces_cascade_delete() {
        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();

        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at
            ) VALUES (
                'p1', 'Isla Volcanica', 'ClienteX', 'Roblox map', 'low-poly', 'medium', 'medium',
                'in_progress', 'high', 3, 1000.0, 500.0, '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00'
            )",
            [],
        )
        .unwrap();

        conn.execute(
            "INSERT INTO project_references (id, project_id, file_path, file_type, added_at, source)
             VALUES ('r1', 'p1', 'C:/refs/a.png', 'image/png', '2026-01-01T00:00:00+00:00', 'upload')",
            [],
        )
        .unwrap();

        let ref_count_before: i64 = conn
            .query_row("SELECT COUNT(*) FROM project_references", [], |r| r.get(0))
            .unwrap();
        assert_eq!(ref_count_before, 1);

        conn.execute("DELETE FROM projects WHERE id = 'p1'", []).unwrap();

        let ref_count_after: i64 = conn
            .query_row("SELECT COUNT(*) FROM project_references", [], |r| r.get(0))
            .unwrap();
        assert_eq!(ref_count_after, 0);
    }

    #[test]
    fn schema_rejects_invalid_status() {
        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();

        let result = conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at
            ) VALUES (
                'p1', 'x', 'y', '', '', 'medium', 'medium',
                'not_a_real_status', 'high', 3, 0.0, 0.0, '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00'
            )",
            [],
        );

        assert!(result.is_err());
    }
}
