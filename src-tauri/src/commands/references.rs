use crate::db::models::ProjectReference;
use crate::db::{new_id, now, projects_dir, to_absolute, DbConnection};
use crate::error::{AppError, AppResult};
use base64::Engine;
use rusqlite::{params, Connection, Row};
use std::path::Path;
use tauri::State;

const MAX_BYTES: u64 = 25 * 1024 * 1024;
const IMAGE_EXTENSIONS: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"];

fn row_to_reference(row: &Row) -> rusqlite::Result<ProjectReference> {
    Ok(ProjectReference {
        id: row.get("id")?,
        project_id: row.get("project_id")?,
        file_path: to_absolute(&row.get::<_, String>("file_path")?),
        file_type: row.get("file_type")?,
        added_at: row.get("added_at")?,
        source: row.get("source")?,
    })
}

/// Reserves `projects/<project>/references/<uuid>.<ext>`; returns the stored
/// (relative) and on-disk paths.
fn new_file(project_id: &str, ext: &str) -> AppResult<(String, std::path::PathBuf)> {
    if uuid::Uuid::parse_str(project_id).is_err() {
        return Err(AppError::Validation("Proyecto inválido.".into()));
    }
    let dir = projects_dir().join(project_id).join("references");
    std::fs::create_dir_all(&dir)?;
    let name = format!("{}.{ext}", new_id());
    Ok((
        format!("projects/{project_id}/references/{name}"),
        dir.join(name),
    ))
}

fn insert_row(
    conn: &Connection,
    project_id: &str,
    path: &str,
    ext: &str,
    source: &str,
) -> AppResult<ProjectReference> {
    let id = new_id();
    conn.execute(
        "INSERT INTO project_references (id, project_id, file_path, file_type, added_at, source)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, project_id, path, ext, now(), source],
    )?;
    Ok(conn.query_row(
        "SELECT * FROM project_references WHERE id = ?1",
        params![id],
        row_to_reference,
    )?)
}

fn too_big() -> AppError {
    AppError::Validation("El archivo supera los 25 MB.".into())
}

fn import_impl(conn: &Connection, project_id: &str, source: &str) -> AppResult<ProjectReference> {
    let ext = Path::new(source)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_lowercase();
    if !IMAGE_EXTENSIONS.contains(&ext.as_str()) {
        return Err(AppError::Validation(
            "Solo se pueden agregar imágenes (png, jpg, gif, webp, bmp, svg).".into(),
        ));
    }
    if std::fs::metadata(source)?.len() > MAX_BYTES {
        return Err(too_big());
    }
    let (relative, destination) = new_file(project_id, &ext)?;
    std::fs::copy(source, &destination)?;
    insert_row(conn, project_id, &relative, &ext, "upload")
}

fn paste_impl(conn: &Connection, project_id: &str, data: &str) -> AppResult<ProjectReference> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|_| AppError::Validation("La imagen pegada está dañada.".into()))?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(too_big());
    }
    let (relative, destination) = new_file(project_id, "png")?;
    std::fs::write(&destination, bytes)?;
    insert_row(conn, project_id, &relative, "png", "clipboard")
}

#[tauri::command]
pub fn import_project_reference(
    db: State<DbConnection>,
    project_id: String,
    source_path: String,
) -> AppResult<ProjectReference> {
    import_impl(&db.lock(), &project_id, &source_path)
}

/// `data` is the pasted image as base64.
#[tauri::command]
pub fn add_clipboard_image_reference(
    db: State<DbConnection>,
    project_id: String,
    data: String,
) -> AppResult<ProjectReference> {
    paste_impl(&db.lock(), &project_id, &data)
}

#[tauri::command]
pub fn list_project_references(
    db: State<DbConnection>,
    project_id: String,
) -> AppResult<Vec<ProjectReference>> {
    let conn = db.lock();
    let mut stmt = conn.prepare(
        "SELECT * FROM project_references WHERE project_id = ?1 ORDER BY added_at DESC",
    )?;
    let rows = stmt.query_map(params![project_id], row_to_reference)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn delete_project_reference(db: State<DbConnection>, id: String) -> AppResult<()> {
    let conn = db.lock();
    let path: String = conn.query_row(
        "SELECT file_path FROM project_references WHERE id = ?1",
        params![id],
        |r| r.get(0),
    )?;
    conn.execute("DELETE FROM project_references WHERE id = ?1", params![id])?;
    // The row is gone; a file we fail to delete is only wasted space.
    if let Err(e) = std::fs::remove_file(to_absolute(&path)) {
        tracing::warn!("could not remove reference file: {e}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::{conn, input, sandbox};

    #[test]
    fn imports_images_only_and_stores_relative_paths() {
        let dir = sandbox();
        let conn = conn();
        let p = crate::commands::projects::create_project_impl(&conn, input(), None).unwrap();
        let image = dir.join("a.PNG");
        std::fs::write(&image, b"x").unwrap();
        let added = import_impl(&conn, &p.id, &image.to_string_lossy()).unwrap();
        assert!(Path::new(&added.file_path).exists());
        let stored: String = conn
            .query_row("SELECT file_path FROM project_references", [], |r| r.get(0))
            .unwrap();
        assert!(stored.starts_with("projects/"));
        let exe = dir.join("a.exe");
        std::fs::write(&exe, b"x").unwrap();
        assert!(import_impl(&conn, &p.id, &exe.to_string_lossy()).is_err());
        assert!(paste_impl(&conn, "..", "eA==").is_err());
    }
}
