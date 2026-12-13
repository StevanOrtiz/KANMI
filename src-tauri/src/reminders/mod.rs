mod audio;

use crate::db::DbConnection;
use chrono::NaiveTime;
use rusqlite::{params, Connection};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

/// Shared state for whichever hourly reminder is currently ringing (if any).
/// `should_play` is the audio thread's stop flag; `active_id` is the
/// `reminders_log` row so acknowledging it can stamp `acknowledged_at`.
pub struct ReminderState {
    pub active_id: Mutex<Option<String>>,
    pub should_play: Arc<AtomicBool>,
}

impl Default for ReminderState {
    fn default() -> Self {
        Self {
            active_id: Mutex::new(None),
            should_play: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ReminderSettings {
    pub enabled: bool,
    pub interval_minutes: i64,
    pub sound_enabled: bool,
    pub volume: f32,
    pub dnd_start: Option<NaiveTime>,
    pub dnd_end: Option<NaiveTime>,
}

fn read_setting(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", params![key], |r| r.get(0))
        .ok()
}

fn parse_time(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s, "%H:%M").ok()
}

impl ReminderSettings {
    pub fn load(conn: &Connection) -> Self {
        Self {
            enabled: read_setting(conn, "reminders.enabled")
                .map(|v| v == "true")
                .unwrap_or(true),
            interval_minutes: read_setting(conn, "reminders.interval_minutes")
                .and_then(|v| v.parse().ok())
                .unwrap_or(60),
            sound_enabled: read_setting(conn, "reminders.sound_enabled")
                .map(|v| v == "true")
                .unwrap_or(true),
            volume: read_setting(conn, "reminders.volume")
                .and_then(|v| v.parse().ok())
                .unwrap_or(0.8),
            dnd_start: read_setting(conn, "reminders.dnd_start").and_then(|v| parse_time(&v)),
            dnd_end: read_setting(conn, "reminders.dnd_end").and_then(|v| parse_time(&v)),
        }
    }
}

/// Whether `now` falls inside the configured "no molestar" window. Handles
/// windows that wrap past midnight (e.g. 22:00–06:00). Disabled (returns
/// false) when either bound is unset or they're equal.
pub fn is_within_dnd(now: NaiveTime, start: Option<NaiveTime>, end: Option<NaiveTime>) -> bool {
    let (Some(start), Some(end)) = (start, end) else {
        return false;
    };
    if start == end {
        return false;
    }
    if start < end {
        now >= start && now < end
    } else {
        now >= start || now < end
    }
}

pub fn should_fire(enabled: bool, dnd_active: bool, has_pending: bool) -> bool {
    enabled && !dnd_active && has_pending
}

/// "Algo vencido/por vencer" (due within 12h) on an active project, or any
/// incomplete checklist item on an active project.
pub fn has_pending_work(conn: &Connection) -> rusqlite::Result<bool> {
    let due_soon_threshold = (chrono::Utc::now() + chrono::Duration::hours(12)).to_rfc3339();

    let overdue_or_due_soon: i64 = conn.query_row(
        "SELECT COUNT(*) FROM projects
         WHERE status != 'completed' AND next_client_update_due_at IS NOT NULL
           AND next_client_update_due_at <= ?1",
        params![due_soon_threshold],
        |r| r.get(0),
    )?;
    if overdue_or_due_soon > 0 {
        return Ok(true);
    }

    let incomplete_checklist: i64 = conn.query_row(
        "SELECT COUNT(*) FROM project_checklist_items pci
         JOIN projects p ON p.id = pci.project_id
         WHERE p.status != 'completed' AND pci.done = 0",
        [],
        |r| r.get(0),
    )?;
    Ok(incomplete_checklist > 0)
}

fn log_reminder(conn: &Connection, kind: &str) -> rusqlite::Result<String> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO reminders_log (id, project_id, type, triggered_at, acknowledged_at)
         VALUES (?1, NULL, ?2, ?3, NULL)",
        params![id, kind, now],
    )?;
    Ok(id)
}

/// Fires a reminder: logs it, brings the window forward, shows a native
/// notification, tells the frontend (which pops the persistent "Ya lo vi"
/// modal), and starts the alarm loop. Shared by the hourly scheduler and the
/// Modo Enfoque "session complete" alert so both funnel through the same
/// must-acknowledge UX and the same anti-stacking guard.
fn fire(app: &AppHandle, kind: &str, body: &str) {
    let db = app.state::<DbConnection>();
    let reminder_state = app.state::<ReminderState>();

    let already_ringing = reminder_state
        .active_id
        .lock()
        .expect("reminder state poisoned")
        .is_some();
    if already_ringing {
        return;
    }

    let (id, sound_enabled, volume) = {
        let conn = db.0.lock().expect("db mutex poisoned");
        let settings = ReminderSettings::load(&conn);
        match log_reminder(&conn, kind) {
            Ok(id) => (id, settings.sound_enabled, settings.volume),
            Err(_) => return,
        }
    };

    *reminder_state.active_id.lock().expect("reminder state poisoned") = Some(id.clone());

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }

    let _ = app.notification().builder().title("Commission Suite").body(body).show();

    let _ = app.emit("reminder:triggered", &id);

    if sound_enabled {
        reminder_state.should_play.store(true, Ordering::SeqCst);
        audio::play_alarm_loop(reminder_state.should_play.clone(), volume);
    }
}

/// Called from the Modo Enfoque timer when a focus session finishes —
/// reuses the exact same persistent alarm the hourly reminder uses.
pub fn fire_focus_session_complete(app: &AppHandle) {
    fire(app, "focus_session_complete", "Sesión de enfoque terminada — revisá cómo seguís.");
}

fn tick(app: &AppHandle) {
    let db = app.state::<DbConnection>();
    let (settings, pending) = {
        let conn = db.0.lock().expect("db mutex poisoned");
        (ReminderSettings::load(&conn), has_pending_work(&conn).unwrap_or(false))
    };

    let dnd_active = is_within_dnd(chrono::Local::now().time(), settings.dnd_start, settings.dnd_end);
    if !should_fire(settings.enabled, dnd_active, pending) {
        return;
    }

    fire(app, "hourly_focus", "Tenés pendientes esperando — abrí la app para revisarlos.");
}

/// How often the scheduler wakes up to check whether it's time to fire.
/// Short relative to the reminder interval so that changing the interval
/// in Settings takes effect almost immediately instead of only after the
/// previously-configured wait finishes.
const HEARTBEAT: Duration = Duration::from_secs(30);

/// Starts the background loop. Runs for the lifetime of the app, independent
/// of which window/tab is focused — this is what makes the hourly nag work
/// even while minimized. Ticks on a short heartbeat and fires once enough
/// time has passed since the last fire, rather than sleeping for the whole
/// interval up front (which would make interval changes stale for up to an
/// hour and made this genuinely hard to test).
pub fn spawn_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut last_checked_at = std::time::Instant::now();
        loop {
            tokio::time::sleep(HEARTBEAT).await;

            let interval_minutes = {
                let db = app.state::<DbConnection>();
                let conn = db.0.lock().expect("db mutex poisoned");
                ReminderSettings::load(&conn).interval_minutes.max(1)
            };
            let interval = Duration::from_secs((interval_minutes * 60) as u64);

            if last_checked_at.elapsed() >= interval {
                tick(&app);
                last_checked_at = std::time::Instant::now();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(h: u32, m: u32) -> NaiveTime {
        NaiveTime::from_hms_opt(h, m, 0).unwrap()
    }

    #[test]
    fn dnd_disabled_when_unset() {
        assert!(!is_within_dnd(t(23, 0), None, None));
        assert!(!is_within_dnd(t(23, 0), Some(t(22, 0)), None));
    }

    #[test]
    fn dnd_same_day_window() {
        // 13:00–15:00
        assert!(!is_within_dnd(t(12, 59), Some(t(13, 0)), Some(t(15, 0))));
        assert!(is_within_dnd(t(13, 0), Some(t(13, 0)), Some(t(15, 0))));
        assert!(is_within_dnd(t(14, 59), Some(t(13, 0)), Some(t(15, 0))));
        assert!(!is_within_dnd(t(15, 0), Some(t(13, 0)), Some(t(15, 0))));
    }

    #[test]
    fn dnd_window_wraps_past_midnight() {
        // 22:00–06:00
        assert!(is_within_dnd(t(23, 30), Some(t(22, 0)), Some(t(6, 0))));
        assert!(is_within_dnd(t(3, 0), Some(t(22, 0)), Some(t(6, 0))));
        assert!(!is_within_dnd(t(12, 0), Some(t(22, 0)), Some(t(6, 0))));
    }

    #[test]
    fn dnd_equal_bounds_means_disabled() {
        assert!(!is_within_dnd(t(10, 0), Some(t(9, 0)), Some(t(9, 0))));
    }

    #[test]
    fn should_fire_requires_enabled_not_dnd_and_pending() {
        assert!(should_fire(true, false, true));
        assert!(!should_fire(false, false, true));
        assert!(!should_fire(true, true, true));
        assert!(!should_fire(true, false, false));
    }

    fn setup_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::schema::migrate(&conn).unwrap();
        conn
    }

    fn insert_project(conn: &Connection, id: &str, status: &str, next_due: Option<&str>) {
        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at,
                next_client_update_due_at
            ) VALUES (?1, 'x', 'y', '', '', 'medium', 'medium', ?2, 'high', 3, 0.0, 0.0,
                '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00', ?3)",
            params![id, status, next_due],
        )
        .unwrap();
    }

    #[test]
    fn no_pending_work_on_empty_db() {
        let conn = setup_db();
        assert!(!has_pending_work(&conn).unwrap());
    }

    #[test]
    fn pending_work_true_when_update_overdue() {
        let conn = setup_db();
        insert_project(&conn, "p1", "in_progress", Some("2020-01-01T00:00:00+00:00"));
        assert!(has_pending_work(&conn).unwrap());
    }

    #[test]
    fn pending_work_false_when_only_completed_project_overdue() {
        let conn = setup_db();
        insert_project(&conn, "p1", "completed", Some("2020-01-01T00:00:00+00:00"));
        assert!(!has_pending_work(&conn).unwrap());
    }

    #[test]
    fn pending_work_true_when_incomplete_checklist_item_exists() {
        let conn = setup_db();
        insert_project(&conn, "p1", "in_progress", None);
        conn.execute(
            "INSERT INTO project_checklist_items (id, project_id, label, done, position, created_at)
             VALUES ('c1', 'p1', 'Blockout', 0, 0, '2026-01-01T00:00:00+00:00')",
            [],
        )
        .unwrap();
        assert!(has_pending_work(&conn).unwrap());
    }

    #[test]
    fn settings_fall_back_to_defaults_when_unset() {
        let conn = setup_db();
        let settings = ReminderSettings::load(&conn);
        assert!(settings.enabled);
        assert_eq!(settings.interval_minutes, 60);
        assert!(settings.sound_enabled);
        assert_eq!(settings.dnd_start, None);
    }

    #[test]
    fn settings_read_stored_values() {
        let conn = setup_db();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('reminders.interval_minutes', '30')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('reminders.dnd_start', '22:00')",
            [],
        )
        .unwrap();
        let settings = ReminderSettings::load(&conn);
        assert_eq!(settings.interval_minutes, 30);
        assert_eq!(settings.dnd_start, Some(t(22, 0)));
    }
}
