use crate::db::models::QuickCapture;
use crate::db::{new_id, now, DbConnection};
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, Row};
use tauri::State;

fn row_to_capture(row: &Row) -> rusqlite::Result<QuickCapture> {
    Ok(QuickCapture {
        id: row.get("id")?,
        text: row.get("text")?,
        created_at: row.get("created_at")?,
        project_id: row.get("project_id")?,
        resolved_at: row.get("resolved_at")?,
    })
}

fn get_capture(conn: &Connection, id: &str) -> AppResult<QuickCapture> {
    Ok(conn.query_row(
        "SELECT * FROM quick_captures WHERE id = ?1",
        params![id],
        row_to_capture,
    )?)
}

fn add_impl(conn: &Connection, text: &str) -> AppResult<QuickCapture> {
    let text = text.trim();
    if text.is_empty() {
        return Err(AppError::Validation("La nota está vacía.".into()));
    }
    let id = new_id();
    conn.execute(
        "INSERT INTO quick_captures (id, text, created_at) VALUES (?1, ?2, ?3)",
        params![id, text, now()],
    )?;
    get_capture(conn, &id)
}

/// Files a note under a project. With `as_step` the note becomes a checklist
/// step in the same transaction, so it can never be resolved into nothing.
fn classify_impl(
    conn: &Connection,
    id: &str,
    project_id: &str,
    as_step: bool,
) -> AppResult<QuickCapture> {
    let capture = get_capture(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    if as_step {
        crate::commands::checklist::add_impl(&tx, project_id, &capture.text, None)?;
    }
    tx.execute(
        "UPDATE quick_captures SET project_id = ?1, resolved_at = ?2 WHERE id = ?3",
        params![project_id, now(), id],
    )?;
    tx.commit()?;
    get_capture(conn, id)
}

#[tauri::command]
pub fn add_quick_capture(db: State<DbConnection>, text: String) -> AppResult<QuickCapture> {
    add_impl(&db.lock(), &text)
}

#[tauri::command]
pub fn list_quick_captures(db: State<DbConnection>) -> AppResult<Vec<QuickCapture>> {
    let conn = db.lock();
    let mut stmt = conn.prepare(
        "SELECT * FROM quick_captures WHERE resolved_at IS NULL ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([], row_to_capture)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn classify_quick_capture(
    db: State<DbConnection>,
    id: String,
    project_id: String,
    as_step: bool,
) -> AppResult<QuickCapture> {
    classify_impl(&db.lock(), &id, &project_id, as_step)
}

/// Sets or clears `resolved_at`: dismiss and its undo.
#[tauri::command]
pub fn set_quick_capture_dismissed(
    db: State<DbConnection>,
    id: String,
    dismissed: bool,
) -> AppResult<()> {
    db.lock().execute(
        "UPDATE quick_captures SET resolved_at = ?1 WHERE id = ?2",
        params![dismissed.then(now), id],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::{conn, input};

    #[test]
    fn classifying_creates_the_step_or_nothing() {
        let conn = conn();
        let p = crate::commands::projects::create_project_impl(&conn, input(), None).unwrap();
        let note = add_impl(&conn, "mandar render").unwrap();
        assert!(classify_impl(&conn, &note.id, "missing", true).is_err());
        assert!(get_capture(&conn, &note.id).unwrap().resolved_at.is_none());
        classify_impl(&conn, &note.id, &p.id, true).unwrap();
        let steps = crate::commands::checklist::list_impl(&conn, &p.id).unwrap();
        assert!(steps.iter().any(|s| s.label == "mandar render"));
    }
}
