use crate::db::models::BackupPreview;
use crate::db::{backups_dir, projects_dir, DbConnection};
use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use tauri::State;

const BACKUP_VERSION: u32 = 2;
const KEEP_AUTOMATIC: usize = 14;

/// Every table, parents before children.
const TABLES: [&str; 16] = [
    "settings",
    "clients",
    "projects",
    "project_references",
    "project_status_history",
    "project_checklist_items",
    "reminders_log",
    "quick_captures",
    "payments",
    "checklist_templates",
    "time_entries",
    "tags",
    "project_tags",
    "games",
    "game_items",
    "game_scans",
];

/// Untyped row dump keyed by column, so old backups keep restoring after new
/// columns are added.
#[derive(Debug, Serialize, Deserialize)]
struct BackupData {
    version: u32,
    exported_at: String,
    tables: HashMap<String, Vec<Value>>,
}

fn sql_to_json(value: rusqlite::types::ValueRef) -> Value {
    use rusqlite::types::ValueRef;
    match value {
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => serde_json::json!(f),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Null | ValueRef::Blob(_) => Value::Null,
    }
}

fn json_to_sql(value: &Value) -> rusqlite::types::Value {
    use rusqlite::types::Value as Sql;
    match value {
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) => n
            .as_i64()
            .map(Sql::Integer)
            .unwrap_or_else(|| Sql::Real(n.as_f64().unwrap_or(0.0))),
        Value::String(s) => Sql::Text(s.clone()),
        _ => Sql::Null,
    }
}

fn table_to_json(conn: &Connection, table: &str) -> AppResult<Vec<Value>> {
    let mut stmt = conn.prepare(&format!("SELECT * FROM {table}"))?;
    let columns: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let rows = stmt.query_map([], move |row| {
        let mut object = serde_json::Map::new();
        for (i, name) in columns.iter().enumerate() {
            object.insert(name.clone(), sql_to_json(row.get_ref(i)?));
        }
        Ok(Value::Object(object))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn table_columns(conn: &Connection, table: &str) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let rows = stmt.query_map([], |r| r.get(1))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Column names end up inside SQL, so only the table's real columns pass.
fn insert_row(conn: &Connection, table: &str, known: &[String], row: &Value) -> AppResult<()> {
    let object = row
        .as_object()
        .ok_or_else(|| AppError::Validation(format!("Backup dañado: fila inválida en {table}.")))?;
    if let Some(unknown) = object.keys().find(|k| !known.contains(k)) {
        return Err(AppError::Validation(format!(
            "Backup dañado o de una versión más nueva: columna desconocida “{unknown}” en {table}."
        )));
    }
    if object.is_empty() {
        return Ok(());
    }
    let columns: Vec<&str> = object.keys().map(String::as_str).collect();
    let placeholders: Vec<String> = (1..=columns.len()).map(|i| format!("?{i}")).collect();
    conn.execute(
        &format!(
            "INSERT INTO {table} ({}) VALUES ({})",
            columns.join(", "),
            placeholders.join(", ")
        ),
        rusqlite::params_from_iter(object.values().map(json_to_sql)),
    )?;
    Ok(())
}

fn collect(conn: &Connection) -> AppResult<BackupData> {
    let mut tables = HashMap::new();
    for table in TABLES {
        tables.insert(table.to_string(), table_to_json(conn, table)?);
    }
    Ok(BackupData {
        version: BACKUP_VERSION,
        exported_at: crate::db::now(),
        tables,
    })
}

fn write_zip(path: &Path, data: &BackupData) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    // Write beside the target and rename, so a crash never leaves half a zip.
    let partial = path.with_extension("zip.partial");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&partial)?);
    let options: zip::write::FileOptions<()> =
        zip::write::FileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    zip.start_file("data.json", options)?;
    zip.write_all(&serde_json::to_vec_pretty(data)?)?;

    let projects = projects_dir();
    for entry in walkdir::WalkDir::new(&projects)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
    {
        let Ok(relative) = entry.path().strip_prefix(&projects) else {
            continue;
        };
        let name = format!("projects/{}", relative.to_string_lossy().replace('\\', "/"));
        zip.start_file(name, options)?;
        let mut buffer = Vec::new();
        std::fs::File::open(entry.path())?.read_to_end(&mut buffer)?;
        zip.write_all(&buffer)?;
    }
    zip.finish()?;
    std::fs::rename(partial, path)?;
    Ok(())
}

fn stamped(prefix: &str) -> PathBuf {
    backups_dir().join(format!(
        "{prefix}-{}.zip",
        chrono::Local::now().format("%Y%m%d-%H%M%S")
    ))
}

/// One automatic backup per local day, keeping the newest 14.
pub fn daily_backup(conn: &Connection) -> AppResult<()> {
    std::fs::create_dir_all(backups_dir())?;
    let today = format!("auto-{}", chrono::Local::now().format("%Y%m%d"));
    let name_starts = |p: &Path, prefix: &str| {
        p.file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with(prefix) && n.ends_with(".zip"))
    };
    let mut automatic: Vec<PathBuf> = std::fs::read_dir(backups_dir())?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| name_starts(p, "auto-"))
        .collect();
    if !automatic.iter().any(|p| name_starts(p, &today)) {
        let path = stamped("auto");
        write_zip(&path, &collect(conn)?)?;
        automatic.push(path);
    }
    automatic.sort();
    let excess = automatic.len().saturating_sub(KEEP_AUTOMATIC);
    for old in &automatic[..excess] {
        std::fs::remove_file(old)?;
    }
    Ok(())
}

struct Extracted {
    data: BackupData,
    dir: PathBuf,
}

impl Drop for Extracted {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn extract(path: &Path) -> AppResult<Extracted> {
    let invalid = || AppError::Validation("El archivo no es un backup de KANMI.".into());
    let mut archive = zip::ZipArchive::new(std::fs::File::open(path)?).map_err(|_| invalid())?;
    let dir = std::env::temp_dir().join(format!("kanmi-restore-{}", crate::db::new_id()));
    std::fs::create_dir_all(&dir)?;
    archive.extract(&dir)?;
    let json = std::fs::read_to_string(dir.join("data.json")).map_err(|_| invalid())?;
    let data = serde_json::from_str(&json)?;
    Ok(Extracted { data, dir })
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    for entry in walkdir::WalkDir::new(from)
        .into_iter()
        .filter_map(Result::ok)
    {
        let Ok(relative) = entry.path().strip_prefix(from) else {
            continue;
        };
        let destination = to.join(relative);
        if entry.file_type().is_dir() {
            std::fs::create_dir_all(&destination)?;
        } else {
            std::fs::copy(entry.path(), &destination)?;
        }
    }
    Ok(())
}

fn restore(conn: &Connection, source: &str) -> AppResult<()> {
    let backup = extract(Path::new(source))?;
    if backup.data.version > BACKUP_VERSION {
        return Err(AppError::Validation(
            "El backup es de una versión más nueva de la app.".into(),
        ));
    }
    // Snapshot the current state first so a bad restore is recoverable.
    write_zip(&stamped("pre-restore"), &collect(conn)?)?;

    let tx = conn.unchecked_transaction()?;
    tx.execute_batch("PRAGMA defer_foreign_keys = ON;")?;
    for table in TABLES.iter().rev() {
        tx.execute(&format!("DELETE FROM {table}"), [])?;
    }
    for table in TABLES {
        // Older backups don't have the newer tables; keep what exists.
        let known = table_columns(&tx, table)?;
        let rows = backup.data.tables.get(table).map(Vec::as_slice);
        for row in rows.unwrap_or_default() {
            insert_row(&tx, table, &known, row)?;
        }
    }
    crate::db::schema::normalize_legacy_data(&tx)?;
    tx.commit()?;

    let projects = projects_dir();
    if projects.exists() {
        std::fs::remove_dir_all(&projects)?;
    }
    std::fs::create_dir_all(&projects)?;
    let extracted = backup.dir.join("projects");
    if extracted.exists() {
        copy_dir(&extracted, &projects)?;
    }
    Ok(())
}

#[tauri::command]
pub fn export_backup(db: State<DbConnection>, destination_path: String) -> AppResult<String> {
    let data = collect(&db.lock())?;
    write_zip(Path::new(&destination_path), &data)?;
    Ok(destination_path)
}

#[tauri::command]
pub fn preview_backup(source_path: String) -> AppResult<BackupPreview> {
    let backup = extract(Path::new(&source_path))?;
    Ok(BackupPreview {
        exported_at: backup.data.exported_at.clone(),
        projects: backup.data.tables.get("projects").map_or(0, Vec::len) as i64,
    })
}

#[tauri::command]
pub fn import_backup(db: State<DbConnection>, source_path: String) -> AppResult<()> {
    restore(&db.lock(), &source_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::projects::{create_project_impl, list_projects_impl};
    use crate::commands::testing::{conn, input, sandbox};

    #[test]
    fn round_trip_restores_projects_notes_and_files() {
        let dir = sandbox();
        let conn = conn();
        let p = create_project_impl(&conn, input(), None).unwrap();
        conn.execute(
            "INSERT INTO quick_captures (id, text, created_at) VALUES ('q', 'nota', '2026-01-01')",
            [],
        )
        .unwrap();
        let file = projects_dir().join(&p.id).join("references").join("a.png");
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, b"img").unwrap();
        let zip = dir.join("b.zip");
        write_zip(&zip, &collect(&conn).unwrap()).unwrap();

        conn.execute_batch("DELETE FROM projects; DELETE FROM quick_captures;")
            .unwrap();
        std::fs::remove_file(&file).unwrap();
        restore(&conn, &zip.to_string_lossy()).unwrap();

        assert_eq!(list_projects_impl(&conn).unwrap().len(), 1);
        assert!(file.exists());
        let notes: i64 = conn
            .query_row("SELECT COUNT(*) FROM quick_captures", [], |r| r.get(0))
            .unwrap();
        assert_eq!(notes, 1);
    }

    #[test]
    fn unknown_columns_are_rejected_and_nothing_changes() {
        let dir = sandbox();
        let conn = conn();
        create_project_impl(&conn, input(), None).unwrap();
        let mut data = collect(&conn).unwrap();
        data.tables.insert(
            "settings".into(),
            vec![serde_json::json!({"key) VALUES (1); --": "x"})],
        );
        let zip = dir.join("bad.zip");
        write_zip(&zip, &data).unwrap();
        assert!(restore(&conn, &zip.to_string_lossy()).is_err());
        assert_eq!(list_projects_impl(&conn).unwrap().len(), 1);
    }

    #[test]
    fn a_corrupt_file_is_an_error_not_a_crash() {
        let dir = sandbox();
        let path = dir.join("junk.zip");
        std::fs::write(&path, b"junk").unwrap();
        assert!(restore(&conn(), &path.to_string_lossy()).is_err());
    }

    #[test]
    fn keeps_fourteen_automatic_backups() {
        sandbox();
        std::fs::create_dir_all(backups_dir()).unwrap();
        for day in 1..=20 {
            let name = format!("auto-200001{day:02}-000000.zip");
            std::fs::write(backups_dir().join(name), b"").unwrap();
        }
        daily_backup(&conn()).unwrap();
        assert_eq!(std::fs::read_dir(backups_dir()).unwrap().count(), 14);
    }
}
