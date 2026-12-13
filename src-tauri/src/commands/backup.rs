use crate::db::{backups_dir, projects_dir, DbConnection};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use tauri::State;

const BACKUP_VERSION: u32 = 1;

/// Every table backed up, in an order that's also safe to restore
/// parents-before-children (foreign keys point from references/history/
/// checklist/reminders back to `projects`).
const TABLES: [&str; 6] = [
    "settings",
    "projects",
    "project_references",
    "project_status_history",
    "project_checklist_items",
    "reminders_log",
];

/// Generic row → JSON dump, keyed by column name. Deliberately untyped
/// (rather than reusing the `Project`/`ChecklistItem`/... structs) so a
/// backup taken today can still be restored after a schema column is added
/// later, without this module needing to change in lockstep.
#[derive(Debug, Serialize, Deserialize)]
struct BackupData {
    version: u32,
    exported_at: String,
    tables: HashMap<String, Vec<Value>>,
}

fn sql_to_json(value: rusqlite::types::ValueRef) -> Value {
    match value {
        rusqlite::types::ValueRef::Null => Value::Null,
        rusqlite::types::ValueRef::Integer(i) => Value::from(i),
        rusqlite::types::ValueRef::Real(f) => serde_json::json!(f),
        rusqlite::types::ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        rusqlite::types::ValueRef::Blob(_) => Value::Null, // no blob columns in this schema
    }
}

fn json_to_sql(value: &Value) -> rusqlite::types::Value {
    match value {
        Value::Null => rusqlite::types::Value::Null,
        Value::Bool(b) => rusqlite::types::Value::Integer(*b as i64),
        Value::Number(n) => n
            .as_i64()
            .map(rusqlite::types::Value::Integer)
            .unwrap_or_else(|| rusqlite::types::Value::Real(n.as_f64().unwrap_or(0.0))),
        Value::String(s) => rusqlite::types::Value::Text(s.clone()),
        _ => rusqlite::types::Value::Null,
    }
}

fn table_to_json(conn: &Connection, table: &str) -> rusqlite::Result<Vec<Value>> {
    let sql = format!("SELECT * FROM {table}");
    let mut stmt = conn.prepare(&sql)?;
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let rows = stmt.query_map([], move |row| {
        let mut obj = serde_json::Map::new();
        for (i, name) in col_names.iter().enumerate() {
            obj.insert(name.clone(), sql_to_json(row.get_ref(i)?));
        }
        Ok(Value::Object(obj))
    })?;
    rows.collect()
}

fn insert_json_row(conn: &Connection, table: &str, row: &Value) -> rusqlite::Result<()> {
    let obj = row.as_object().expect("backup row is not an object");
    let columns: Vec<&str> = obj.keys().map(|k| k.as_str()).collect();
    let placeholders: Vec<String> = (1..=columns.len()).map(|i| format!("?{i}")).collect();
    let sql = format!(
        "INSERT INTO {table} ({}) VALUES ({})",
        columns.join(", "),
        placeholders.join(", ")
    );
    let values: Vec<rusqlite::types::Value> = columns.iter().map(|c| json_to_sql(&obj[*c])).collect();
    let params: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
    conn.execute(&sql, params.as_slice())?;
    Ok(())
}

fn collect_backup_data(conn: &Connection) -> rusqlite::Result<BackupData> {
    let mut tables = HashMap::new();
    for table in TABLES {
        tables.insert(table.to_string(), table_to_json(conn, table)?);
    }
    Ok(BackupData {
        version: BACKUP_VERSION,
        exported_at: chrono::Utc::now().to_rfc3339(),
        tables,
    })
}

fn write_backup_zip(path: &Path, data: &BackupData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = std::fs::File::create(path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let options: zip::write::FileOptions<()> =
        zip::write::FileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    zip.start_file("data.json", options).map_err(|e| e.to_string())?;
    let json = serde_json::to_vec_pretty(data).map_err(|e| e.to_string())?;
    zip.write_all(&json).map_err(|e| e.to_string())?;

    let proj_dir = projects_dir();
    if proj_dir.exists() {
        let base = proj_dir
            .parent()
            .expect("projects_dir always has a parent (the app root)");
        for entry in walkdir::WalkDir::new(&proj_dir)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let rel = entry.path().strip_prefix(base).map_err(|e| e.to_string())?;
            let name = rel.to_string_lossy().replace('\\', "/");
            zip.start_file(name, options).map_err(|e| e.to_string())?;
            let mut buf = Vec::new();
            std::fs::File::open(entry.path())
                .and_then(|mut f| f.read_to_end(&mut buf))
                .map_err(|e| e.to_string())?;
            zip.write_all(&buf).map_err(|e| e.to_string())?;
        }
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

fn copy_dir_recursive(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in walkdir::WalkDir::new(from).into_iter().filter_map(|e| e.ok()) {
        let rel = entry.path().strip_prefix(from).unwrap();
        let dest = to.join(rel);
        if entry.file_type().is_dir() {
            std::fs::create_dir_all(&dest)?;
        } else {
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::copy(entry.path(), &dest)?;
        }
    }
    Ok(())
}

fn export_backup_impl(conn: &Connection, destination_path: Option<&str>) -> Result<String, String> {
    let data = collect_backup_data(conn).map_err(|e| e.to_string())?;

    let auto_path = backups_dir().join(format!(
        "backup-{}.zip",
        chrono::Utc::now().format("%Y%m%d-%H%M%S")
    ));
    write_backup_zip(&auto_path, &data)?;

    if let Some(dest) = destination_path {
        write_backup_zip(Path::new(dest), &data)?;
        Ok(dest.to_string())
    } else {
        Ok(auto_path.to_string_lossy().into_owned())
    }
}

fn extract_backup(path: &Path) -> Result<(BackupData, PathBuf), String> {
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| "El archivo no es un backup válido.".to_string())?;
    let temp_dir = std::env::temp_dir().join(format!("commission-suite-restore-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;
    archive.extract(&temp_dir).map_err(|e| e.to_string())?;

    let data_path = temp_dir.join("data.json");
    let json_str = std::fs::read_to_string(&data_path)
        .map_err(|_| "El backup no contiene data.json — no es un backup de Commission Suite.".to_string())?;
    let data: BackupData = serde_json::from_str(&json_str)
        .map_err(|e| format!("data.json del backup está corrupto: {e}"))?;

    Ok((data, temp_dir))
}

fn restore_backup_impl(conn: &Connection, source_path: &str) -> Result<(), String> {
    let (data, temp_dir) = extract_backup(Path::new(source_path))?;

    // Safety snapshot of the current state before touching anything, so a
    // bad restore is always recoverable.
    let current = collect_backup_data(conn).map_err(|e| e.to_string())?;
    let safety_path = backups_dir().join(format!(
        "pre-restore-{}.zip",
        chrono::Utc::now().format("%Y%m%d-%H%M%S")
    ));
    write_backup_zip(&safety_path, &current)?;

    let restore_tables = || -> rusqlite::Result<()> {
        conn.execute_batch("BEGIN;")?;
        // Deleting projects cascades references/history/checklist/reminders.
        conn.execute("DELETE FROM projects", [])?;
        conn.execute("DELETE FROM settings", [])?;

        for table in TABLES {
            for row in data.tables.get(table).cloned().unwrap_or_default() {
                insert_json_row(conn, table, &row)?;
            }
        }
        conn.execute_batch("COMMIT;")?;
        Ok(())
    };

    if let Err(e) = restore_tables() {
        let _ = conn.execute_batch("ROLLBACK;");
        let _ = std::fs::remove_dir_all(&temp_dir);
        return Err(format!(
            "No se pudo restaurar (se conservan tus datos originales): {e}"
        ));
    }

    let proj_dir = projects_dir();
    if proj_dir.exists() {
        std::fs::remove_dir_all(&proj_dir).map_err(|e| e.to_string())?;
    }
    let extracted_projects = temp_dir.join("projects");
    if extracted_projects.exists() {
        if std::fs::rename(&extracted_projects, &proj_dir).is_err() {
            copy_dir_recursive(&extracted_projects, &proj_dir).map_err(|e| e.to_string())?;
        }
    } else {
        std::fs::create_dir_all(&proj_dir).map_err(|e| e.to_string())?;
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
    Ok(())
}

#[tauri::command]
pub fn export_backup(db: State<DbConnection>, destination_path: Option<String>) -> Result<String, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    export_backup_impl(&conn, destination_path.as_deref())
}

#[tauri::command]
pub fn import_backup(db: State<DbConnection>, source_path: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    restore_backup_impl(&conn, &source_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{init_app_root_for_test, schema};

    fn setup() -> (Connection, PathBuf) {
        let root = std::env::temp_dir().join(format!("cs-backup-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        init_app_root_for_test(root.clone());

        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();
        (conn, root)
    }

    fn seed_project(conn: &Connection, id: &str) {
        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at
            ) VALUES (?1, 'Isla', 'Cliente', '', '', 'medium', 'medium', 'in_progress', 'high',
                3, 100.0, 50.0, '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00')",
            rusqlite::params![id],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO project_checklist_items (id, project_id, label, done, position, created_at)
             VALUES ('c1', ?1, 'Blockout', 0, 0, '2026-01-01T00:00:00+00:00')",
            rusqlite::params![id],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('reminders.volume', '0.7')",
            [],
        )
        .unwrap();
    }

    #[test]
    fn export_then_import_round_trips_all_table_data() {
        let (conn, root) = setup();
        seed_project(&conn, "p1");
        std::fs::create_dir_all(root.join("projects").join("p1").join("references")).unwrap();
        std::fs::write(
            root.join("projects").join("p1").join("references").join("a.png"),
            b"fake image bytes",
        )
        .unwrap();

        let backup_path = root.join("manual-backup.zip");
        let returned_path =
            export_backup_impl(&conn, Some(backup_path.to_str().unwrap())).unwrap();
        assert_eq!(returned_path, backup_path.to_str().unwrap());
        assert!(backup_path.exists());
        // The auto-save copy in backups/ should also exist.
        assert!(root.join("backups").read_dir().unwrap().next().is_some());

        // Wipe everything, then restore.
        conn.execute("DELETE FROM projects", []).unwrap();
        conn.execute("DELETE FROM settings", []).unwrap();
        std::fs::remove_dir_all(root.join("projects")).unwrap();
        std::fs::create_dir_all(root.join("projects")).unwrap();

        restore_backup_impl(&conn, backup_path.to_str().unwrap()).unwrap();

        let project_count: i64 = conn.query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0)).unwrap();
        assert_eq!(project_count, 1);
        let checklist_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM project_checklist_items", [], |r| r.get(0))
            .unwrap();
        assert_eq!(checklist_count, 1);
        let volume: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'reminders.volume'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(volume, "0.7");

        let restored_file = root.join("projects").join("p1").join("references").join("a.png");
        assert!(restored_file.exists());
        assert_eq!(std::fs::read(restored_file).unwrap(), b"fake image bytes");
    }

    #[test]
    fn restore_takes_a_safety_snapshot_before_overwriting() {
        let (conn, root) = setup();
        seed_project(&conn, "original");

        // A second, unrelated in-memory DB standing in for "the backup file's
        // contents" — deliberately *not* pointed at its own app root (only
        // one root is active per thread at a time; see `init_app_root_for_test`).
        // `export_backup_impl` is given an explicit destination path, so it
        // doesn't need one, and the auto-save side effect correctly lands
        // under this test's single active root.
        let conn2 = Connection::open_in_memory().unwrap();
        schema::migrate(&conn2).unwrap();
        seed_project(&conn2, "replacement");

        let backup_path = root.join("incoming.zip");
        export_backup_impl(&conn2, Some(backup_path.to_str().unwrap())).unwrap();

        let backups_before = std::fs::read_dir(root.join("backups")).map(|d| d.count()).unwrap_or(0);
        restore_backup_impl(&conn, backup_path.to_str().unwrap()).unwrap();
        let backups_after = std::fs::read_dir(root.join("backups")).unwrap().count();

        assert!(backups_after > backups_before, "expected a pre-restore safety snapshot to be written");

        let ids: Vec<String> = conn
            .prepare("SELECT id FROM projects")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .filter_map(|r| r.ok())
            .collect();
        assert_eq!(ids, vec!["replacement".to_string()]);
    }

    #[test]
    fn import_rejects_a_file_that_is_not_a_zip() {
        let (conn, root) = setup();
        let bogus = root.join("not-a-backup.zip");
        std::fs::write(&bogus, b"definitely not a zip file").unwrap();

        let result = restore_backup_impl(&conn, bogus.to_str().unwrap());
        assert!(result.is_err());
    }
}
