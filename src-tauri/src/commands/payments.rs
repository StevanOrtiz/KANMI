use crate::db::models::{Payment, PaymentInput, TimeEntry};
use crate::db::{new_id, now, DbConnection};
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection};
use tauri::State;

fn add_impl(conn: &Connection, input: PaymentInput) -> AppResult<()> {
    if input.amount.is_nan() || input.amount <= 0.0 {
        return Err(AppError::Validation(
            "El monto debe ser mayor que 0.".into(),
        ));
    }
    if chrono::NaiveDate::parse_from_str(&input.paid_at, "%Y-%m-%d").is_err() {
        return Err(AppError::Validation("Fecha de pago inválida.".into()));
    }
    let currency: String = conn.query_row(
        "SELECT currency FROM projects WHERE id = ?1",
        params![input.project_id],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO payments (id, project_id, amount, currency, paid_at, method, note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            new_id(),
            input.project_id,
            input.amount,
            currency,
            input.paid_at,
            input.method,
            input.note,
            now()
        ],
    )?;
    conn.execute(
        "UPDATE projects SET updated_at = ?1 WHERE id = ?2",
        params![now(), input.project_id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn add_payment(db: State<DbConnection>, input: PaymentInput) -> AppResult<()> {
    add_impl(&db.lock(), input)
}

#[tauri::command]
pub fn list_payments(db: State<DbConnection>, project_id: String) -> AppResult<Vec<Payment>> {
    let conn = db.lock();
    let mut stmt = conn.prepare(
        "SELECT id, project_id, amount, currency, paid_at, method, note FROM payments
         WHERE project_id = ?1 ORDER BY paid_at DESC, created_at DESC",
    )?;
    let rows = stmt.query_map(params![project_id], |r| {
        Ok(Payment {
            id: r.get(0)?,
            project_id: r.get(1)?,
            amount: r.get(2)?,
            currency: r.get(3)?,
            paid_at: r.get(4)?,
            method: r.get(5)?,
            note: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn delete_payment(db: State<DbConnection>, id: String) -> AppResult<()> {
    db.lock()
        .execute("DELETE FROM payments WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn add_time_entry(
    db: State<DbConnection>,
    project_id: String,
    step_id: Option<String>,
    seconds: i64,
    started_at: String,
) -> AppResult<()> {
    if seconds <= 0 {
        return Ok(());
    }
    db.lock().execute(
        "INSERT INTO time_entries (id, project_id, step_id, seconds, started_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![new_id(), project_id, step_id, seconds, started_at],
    )?;
    Ok(())
}

#[tauri::command]
pub fn list_time_entries(db: State<DbConnection>, project_id: String) -> AppResult<Vec<TimeEntry>> {
    let conn = db.lock();
    let mut stmt = conn.prepare(
        "SELECT id, project_id, step_id, seconds, started_at FROM time_entries
         WHERE project_id = ?1 ORDER BY started_at DESC",
    )?;
    let rows = stmt.query_map(params![project_id], |r| {
        Ok(TimeEntry {
            id: r.get(0)?,
            project_id: r.get(1)?,
            step_id: r.get(2)?,
            seconds: r.get(3)?,
            started_at: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::projects::{create_project_impl, get_project_impl};
    use crate::commands::testing::{conn, input};

    #[test]
    fn payments_add_up_on_the_project() {
        let conn = conn();
        let p = create_project_impl(&conn, input(), None).unwrap();
        let pay = |amount| PaymentInput {
            project_id: p.id.clone(),
            amount,
            paid_at: "2026-12-13".into(),
            method: "PayPal".into(),
            note: String::new(),
        };
        add_impl(&conn, pay(150.0)).unwrap();
        add_impl(&conn, pay(50.0)).unwrap();
        assert!(add_impl(&conn, pay(0.0)).is_err());
        assert_eq!(get_project_impl(&conn, &p.id).unwrap().paid_amount, 200.0);
    }
}
