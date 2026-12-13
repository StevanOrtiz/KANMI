use crate::db::models::ProjectReference;
use crate::db::{projects_dir, DbConnection};
use rusqlite::{params, Connection, Row};
use std::path::Path;
use tauri::State;

fn row_to_reference(row: &Row) -> rusqlite::Result<ProjectReference> {
    Ok(ProjectReference {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        file_path: row.get("file_path")?,
        file_type: row.get("file_type")?,
        added_at: row.get("added_at")?,
        source: row.get("source")?,
    })
}

fn references_dir(project_id: &str) -> std::io::Result<std::path::PathBuf> {
    let dir = projects_dir().join(project_id).join("references");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn insert_reference_row(
    conn: &Connection,
    project_id: &str,
    file_path: &str,
    file_type: &str,
    source: &str,
) -> rusqlite::Result<ProjectReference> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO project_references (id, project_id, file_path, file_type, added_at, source)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, project_id, file_path, file_type, now, source],
    )?;

    conn.query_row(
        "SELECT * FROM project_references WHERE id = ?1",
        params![id],
        row_to_reference,
    )
}

fn import_project_reference_impl(
    conn: &Connection,
    project_id: &str,
    source_path: &str,
) -> std::io::Result<rusqlite::Result<ProjectReference>> {
    let dir = references_dir(project_id)?;
    let ext = Path::new(source_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("bin")
        .to_lowercase();
    let dest = dir.join(format!("{}.{}", uuid::Uuid::new_v4(), ext));

    std::fs::copy(source_path, &dest)?;

    Ok(insert_reference_row(conn, project_id, &dest.to_string_lossy(), &ext, "upload"))
}

fn add_clipboard_image_reference_impl(
    conn: &Connection,
    project_id: &str,
    bytes: Vec<u8>,
) -> std::io::Result<rusqlite::Result<ProjectReference>> {
    let dir = references_dir(project_id)?;
    let dest = dir.join(format!("{}.png", uuid::Uuid::new_v4()));

    std::fs::write(&dest, bytes)?;

    Ok(insert_reference_row(conn, project_id, &dest.to_string_lossy(), "png", "clipboard"))
}

fn list_project_references_impl(
    conn: &Connection,
    project_id: &str,
) -> rusqlite::Result<Vec<ProjectReference>> {
    let mut stmt =
        conn.prepare("SELECT * FROM project_references WHERE project_id = ?1 ORDER BY added_at DESC")?;
    let rows = stmt.query_map(params![project_id], row_to_reference)?;
    rows.collect()
}

fn delete_project_reference_impl(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    let file_path: Option<String> = conn
        .query_row(
            "SELECT file_path FROM project_references WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .ok();

    conn.execute("DELETE FROM project_references WHERE id = ?1", params![id])?;

    if let Some(path) = file_path {
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}

/// Copies a file the user picked (via the native file dialog) into the
/// project's own `references/` folder and records it.
#[tauri::command]
pub fn import_project_reference(
    db: State<DbConnection>,
    project_id: String,
    source_path: String,
) -> Result<ProjectReference, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    import_project_reference_impl(&conn, &project_id, &source_path)
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Saves an image pasted from the clipboard (Ctrl+V in the Referencias tab)
/// into the project's `references/` folder.
#[tauri::command]
pub fn add_clipboard_image_reference(
    db: State<DbConnection>,
    project_id: String,
    bytes: Vec<u8>,
) -> Result<ProjectReference, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    add_clipboard_image_reference_impl(&conn, &project_id, bytes)
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_project_references(
    db: State<DbConnection>,
    project_id: String,
) -> Result<Vec<ProjectReference>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_project_references_impl(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_project_reference(db: State<DbConnection>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_project_reference_impl(&conn, &id).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{init_app_root_for_test, schema};

    fn setup() -> Connection {
        init_app_root_for_test(std::env::temp_dir().join("commission_suite_test_root"));
        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();
        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at
            ) VALUES (
                'p1', 'x', 'y', '', '', 'medium', 'medium',
                'in_progress', 'high', 3, 0.0, 0.0, '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00'
            )",
            [],
        )
        .unwrap();
        conn
    }

    #[test]
    fn import_copies_the_file_into_the_project_references_folder() {
        let conn = setup();
        let source = std::env::temp_dir().join(format!("cs-test-src-{}.png", uuid::Uuid::new_v4()));
        std::fs::write(&source, b"fake png bytes").unwrap();

        let reference = import_project_reference_impl(&conn, "p1", source.to_str().unwrap())
            .unwrap()
            .unwrap();

        assert_eq!(reference.file_type, "png");
        assert_eq!(reference.source, "upload");
        assert!(Path::new(&reference.file_path).exists());
        assert_eq!(
            std::fs::read(&reference.file_path).unwrap(),
            b"fake png bytes"
        );

        std::fs::remove_file(&source).ok();
        std::fs::remove_file(&reference.file_path).ok();
    }

    #[test]
    fn clipboard_paste_writes_bytes_as_png() {
        let conn = setup();
        let reference =
            add_clipboard_image_reference_impl(&conn, "p1", vec![1, 2, 3, 4]).unwrap().unwrap();

        assert_eq!(reference.file_type, "png");
        assert_eq!(reference.source, "clipboard");
        assert_eq!(std::fs::read(&reference.file_path).unwrap(), vec![1, 2, 3, 4]);

        std::fs::remove_file(&reference.file_path).ok();
    }

    #[test]
    fn delete_removes_both_the_row_and_the_file() {
        let conn = setup();
        let reference =
            add_clipboard_image_reference_impl(&conn, "p1", vec![9]).unwrap().unwrap();
        assert!(Path::new(&reference.file_path).exists());

        delete_project_reference_impl(&conn, &reference.id).unwrap();

        assert!(!Path::new(&reference.file_path).exists());
        assert_eq!(list_project_references_impl(&conn, "p1").unwrap().len(), 0);
    }

    #[test]
    fn list_orders_most_recent_first() {
        let conn = setup();
        add_clipboard_image_reference_impl(&conn, "p1", vec![1]).unwrap().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let second = add_clipboard_image_reference_impl(&conn, "p1", vec![2]).unwrap().unwrap();

        let list = list_project_references_impl(&conn, "p1").unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, second.id);

        for r in &list {
            std::fs::remove_file(&r.file_path).ok();
        }
    }
}
