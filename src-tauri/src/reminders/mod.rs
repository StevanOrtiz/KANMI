mod audio;

use crate::db::{read_setting, write_setting, DbConnection};
use chrono::NaiveTime;
use rusqlite::{params, Connection};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

/// The reminder currently ringing, if any.
pub struct ReminderState {
    active_id: Mutex<Option<String>>,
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

impl ReminderState {
    fn active(&self) -> std::sync::MutexGuard<'_, Option<String>> {
        self.active_id.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn take_active(&self) -> Option<String> {
        self.active().take()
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
    /// Remind when a delivery is this close...
    pub days_before: i64,
    /// ...or when a project hasn't moved for this long.
    pub stale_hours: i64,
}

impl ReminderSettings {
    pub fn load(conn: &Connection) -> Self {
        let text = |key: &str| read_setting(conn, key);
        let number =
            |key: &str, fallback: i64| text(key).and_then(|v| v.parse().ok()).unwrap_or(fallback);
        let flag = |key: &str| text(key).map(|v| v == "true").unwrap_or(true);
        let time = |key: &str| text(key).and_then(|v| NaiveTime::parse_from_str(&v, "%H:%M").ok());
        Self {
            enabled: flag("reminders.enabled"),
            interval_minutes: number("reminders.interval_minutes", 60).max(1),
            sound_enabled: flag("reminders.sound_enabled"),
            volume: text("reminders.volume")
                .and_then(|v| v.parse().ok())
                .unwrap_or(0.8),
            dnd_start: time("reminders.dnd_start"),
            dnd_end: time("reminders.dnd_end"),
            days_before: number("reminders.days_before", 3).max(0),
            stale_hours: number("reminders.stale_hours", 24).max(1),
        }
    }
}

/// Handles quiet windows that wrap past midnight.
pub fn is_within_dnd(now: NaiveTime, start: Option<NaiveTime>, end: Option<NaiveTime>) -> bool {
    let (Some(start), Some(end)) = (start, end) else {
        return false;
    };
    if start < end {
        now >= start && now < end
    } else if start > end {
        now >= start || now < end
    } else {
        false
    }
}

fn is_quiet_now(settings: &ReminderSettings) -> bool {
    is_within_dnd(
        chrono::Local::now().time(),
        settings.dnd_start,
        settings.dnd_end,
    )
}

/// An open project due within `days_before`, or untouched for `stale_hours`.
pub fn has_pending_work(conn: &Connection, settings: &ReminderSettings) -> rusqlite::Result<bool> {
    let due_limit = (chrono::Local::now().date_naive()
        + chrono::Duration::days(settings.days_before))
    .format("%Y-%m-%d")
    .to_string();
    let stale_before =
        (chrono::Utc::now() - chrono::Duration::hours(settings.stale_hours)).to_rfc3339();
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM projects
            WHERE deleted_at IS NULL AND status IN ('waiting_payment','in_progress','in_revision')
              AND ((estimated_delivery_date IS NOT NULL AND estimated_delivery_date <= ?1)
                   OR julianday(updated_at) < julianday(?2)))",
        params![due_limit, stale_before],
        |r| r.get(0),
    )
}

fn log_reminder(conn: &Connection, kind: &str) -> rusqlite::Result<String> {
    let id = crate::db::new_id();
    conn.execute(
        "INSERT INTO reminders_log (id, type, triggered_at) VALUES (?1, ?2, ?3)",
        params![id, kind, crate::db::now()],
    )?;
    Ok(id)
}

use crate::i18n::pick;

fn notify(app: &AppHandle, body: &str) {
    if let Err(e) = app
        .notification()
        .builder()
        .title("Commission Suite")
        .body(body)
        .show()
    {
        tracing::warn!("notification failed: {e}");
    }
}

/// The persistent reminder: window, notification, modal and alarm.
fn fire(app: &AppHandle, kind: &str, body: &str) {
    let state = app.state::<ReminderState>();
    if state.active().is_some() {
        return;
    }
    let (id, settings) = {
        let db = app.state::<DbConnection>();
        let conn = db.lock();
        match log_reminder(&conn, kind) {
            Ok(id) => (id, ReminderSettings::load(&conn)),
            Err(e) => {
                tracing::error!("could not log reminder: {e}");
                return;
            }
        }
    };
    *state.active() = Some(id.clone());

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    notify(app, body);
    let _ = app.emit("reminder:triggered", &id);
    if settings.sound_enabled {
        state.should_play.store(true, Ordering::SeqCst);
        audio::play_alarm_loop(state.should_play.clone(), settings.volume);
    }
}

pub fn fire_focus_session_complete(app: &AppHandle) {
    let english = crate::i18n::english(&app.state::<DbConnection>().lock());
    fire(
        app,
        "focus_session_complete",
        pick(
            english,
            "Sesión de enfoque terminada — revisá cómo seguís.",
            "Focus session finished — check what comes next.",
        ),
    );
}

/// Projects delivering today or tomorrow that haven't been announced yet.
fn deliveries_to_announce(conn: &Connection) -> rusqlite::Result<Vec<String>> {
    let today = chrono::Local::now().date_naive();
    let tomorrow = today + chrono::Duration::days(1);
    let due: Vec<(String, String, String)> = conn
        .prepare(
            "SELECT id, name, estimated_delivery_date FROM projects
             WHERE deleted_at IS NULL AND status IN ('waiting_payment','in_progress','in_revision')
               AND estimated_delivery_date BETWEEN ?1 AND ?2",
        )?
        .query_map(params![today.to_string(), tomorrow.to_string()], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })?
        .collect::<rusqlite::Result<_>>()?;

    let mut names = Vec::new();
    for (id, name, date) in due {
        let key = format!("notified.{id}");
        if read_setting(conn, &key).as_deref() != Some(date.as_str()) {
            write_setting(conn, &key, &date)?;
            names.push(name);
        }
    }
    Ok(names)
}

fn tick(app: &AppHandle) {
    let (settings, pending) = {
        let db = app.state::<DbConnection>();
        let conn = db.lock();
        let settings = ReminderSettings::load(&conn);
        let pending = has_pending_work(&conn, &settings).unwrap_or(false);
        (settings, pending)
    };
    if settings.enabled && !is_quiet_now(&settings) && pending {
        let english = crate::i18n::english(&app.state::<DbConnection>().lock());
        fire(
            app,
            "hourly_focus",
            pick(
                english,
                "Tenés pendientes esperando — abrí la app para revisarlos.",
                "You have pending work — open the app to check it.",
            ),
        );
    }
}

/// Once a minute: delivery notices and the daily backup.
fn housekeeping(app: &AppHandle) {
    let db = app.state::<DbConnection>();
    let conn = db.lock();
    if !is_quiet_now(&ReminderSettings::load(&conn)) {
        match deliveries_to_announce(&conn) {
            Ok(names) => {
                for name in names {
                    let body = if crate::i18n::english(&conn) {
                        format!("“{name}” is due in less than 24 h.")
                    } else {
                        format!("“{name}” se entrega en menos de 24 h.")
                    };
                    notify(app, &body);
                }
            }
            Err(e) => tracing::warn!("delivery check failed: {e}"),
        }
    }
    if let Err(e) = crate::commands::backup::daily_backup(&conn) {
        tracing::error!("automatic backup failed: {e}");
    }
}

/// How often the scheduler wakes up, so interval changes apply quickly.
const HEARTBEAT: Duration = Duration::from_secs(30);

pub fn spawn_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut last_reminder = std::time::Instant::now();
        let mut beats: u64 = 0;
        loop {
            tokio::time::sleep(HEARTBEAT).await;
            beats += 1;
            if beats.is_multiple_of(2) {
                housekeeping(&app);
            }
            let minutes = {
                let db = app.state::<DbConnection>();
                let conn = db.lock();
                ReminderSettings::load(&conn).interval_minutes
            };
            if last_reminder.elapsed() >= Duration::from_secs(minutes as u64 * 60) {
                tick(&app);
                last_reminder = std::time::Instant::now();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::projects::create_project_impl;
    use crate::commands::testing::{conn, input};

    fn at(h: u32) -> NaiveTime {
        NaiveTime::from_hms_opt(h, 0, 0).unwrap()
    }

    #[test]
    fn quiet_hours_wrap_past_midnight() {
        assert!(is_within_dnd(at(23), Some(at(22)), Some(at(6))));
        assert!(is_within_dnd(at(5), Some(at(22)), Some(at(6))));
        assert!(!is_within_dnd(at(12), Some(at(22)), Some(at(6))));
        assert!(!is_within_dnd(at(12), Some(at(9)), Some(at(9))));
    }

    #[test]
    fn a_fresh_project_due_far_away_does_not_nag() {
        let conn = conn();
        let mut project = input();
        project.estimated_delivery_date = Some("2099-01-01".into());
        create_project_impl(&conn, project, None).unwrap();
        let settings = ReminderSettings::load(&conn);
        assert!(!has_pending_work(&conn, &settings).unwrap());

        conn.execute(
            "UPDATE projects SET updated_at = '2000-01-01T00:00:00+00:00'",
            [],
        )
        .unwrap();
        assert!(has_pending_work(&conn, &settings).unwrap());
    }
}
