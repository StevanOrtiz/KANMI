//! Clients, tags and the dashboard figures.
use crate::db::models::{Client, MoneySummary};
use crate::db::DbConnection;
use crate::error::AppResult;
use rusqlite::{params, Connection};
use tauri::State;

#[tauri::command]
pub fn list_clients(db: State<DbConnection>) -> AppResult<Vec<Client>> {
    let conn = db.lock();
    let mut stmt = conn.prepare(
        "SELECT c.id, c.name, c.contact, c.notes, COUNT(p.id),
                COALESCE(SUM(p.total_price * p.exchange_rate), 0)
         FROM clients c
         LEFT JOIN projects p ON p.client_id = c.id AND p.deleted_at IS NULL
         GROUP BY c.id ORDER BY c.name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Client {
            id: r.get(0)?,
            name: r.get(1)?,
            contact: r.get(2)?,
            notes: r.get(3)?,
            project_count: r.get(4)?,
            billed: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn update_client(
    db: State<DbConnection>,
    id: String,
    contact: String,
    notes: String,
) -> AppResult<()> {
    db.lock().execute(
        "UPDATE clients SET contact = ?1, notes = ?2 WHERE id = ?3",
        params![contact, notes, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn list_tags(db: State<DbConnection>) -> AppResult<Vec<String>> {
    let conn = db.lock();
    let mut stmt = conn.prepare("SELECT name FROM tags ORDER BY name COLLATE NOCASE")?;
    let rows = stmt.query_map([], |r| r.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn money_impl(conn: &Connection, month: &str) -> AppResult<MoneySummary> {
    let collected_this_month = conn.query_row(
        "SELECT COALESCE(SUM(pay.amount * p.exchange_rate), 0) FROM payments pay
         JOIN projects p ON p.id = pay.project_id
         WHERE p.deleted_at IS NULL AND substr(pay.paid_at, 1, 7) = ?1",
        params![month],
        |r| r.get(0),
    )?;
    let pending = conn.query_row(
        "SELECT COALESCE(SUM(MAX(p.total_price -
                (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE project_id = p.id), 0)
             * p.exchange_rate), 0)
         FROM projects p WHERE p.deleted_at IS NULL",
        [],
        |r| r.get(0),
    )?;
    Ok(MoneySummary {
        collected_this_month,
        pending,
    })
}

#[tauri::command]
pub fn money_summary(db: State<DbConnection>) -> AppResult<MoneySummary> {
    money_impl(
        &db.lock(),
        &chrono::Local::now().format("%Y-%m").to_string(),
    )
}

/// Days (out of the last 7, local time) with at least one client check-in.
#[tauri::command]
pub fn checkin_streak(db: State<DbConnection>) -> AppResult<i64> {
    Ok(db.lock().query_row(
        "SELECT COUNT(DISTINCT date(triggered_at, 'localtime')) FROM reminders_log
         WHERE type = 'client_update_sent'
           AND date(triggered_at, 'localtime') > date('now', 'localtime', '-7 days')",
        [],
        |r| r.get(0),
    )?)
}
