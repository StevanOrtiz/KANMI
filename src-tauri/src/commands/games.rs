//! The Roblox game hub: games, their systems / bugs / ideas / release notes /
//! publish checks, and read-only scans of the place open in Studio.
use crate::db::models::{
    Game, GameInput, GameItem, GameItemInput, ScanData, ScanResult, StudioInfo,
};
use crate::db::{new_id, now, DbConnection};
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, Row};
use std::collections::HashMap;
use tauri::State;

const KINDS: [&str; 6] = ["system", "bug", "idea", "release", "check", "asset"];
/// Scans kept per game; older ones are dropped.
const KEEP_SCANS: i64 = 10;

/// Spanish keys; the frontend translates them like the built-in step names.
const PUBLISH_CHECKS: [&str; 9] = [
    "DataStore probado en un servidor real",
    "Compras y pases probados con Robux reales",
    "Remotes validados en el servidor",
    "Probado en móvil",
    "Probado con gamepad",
    "Primera experiencia del jugador revisada",
    "Ícono, miniatura y descripción listos",
    "Permisos de los assets revisados",
    "Notas de la versión escritas",
];

const SELECT_GAME: &str = "
    SELECT g.id, g.name, g.place_id, g.notes, g.created_at,
        (SELECT COUNT(*) FROM game_items i
            WHERE i.game_id = g.id AND i.kind = 'bug' AND i.status = 'open') AS open_bugs,
        (SELECT COUNT(*) FROM game_items i
            WHERE i.game_id = g.id AND i.kind = 'system') AS systems,
        (SELECT COUNT(*) FROM game_items i
            WHERE i.game_id = g.id AND i.kind = 'check' AND i.status = 'done') AS checks_done,
        (SELECT COUNT(*) FROM game_items i
            WHERE i.game_id = g.id AND i.kind = 'check') AS checks_total
    FROM games g";

fn row_to_game(row: &Row) -> rusqlite::Result<Game> {
    Ok(Game {
        id: row.get("id")?,
        name: row.get("name")?,
        place_id: row.get("place_id")?,
        notes: row.get("notes")?,
        created_at: row.get("created_at")?,
        open_bugs: row.get("open_bugs")?,
        systems: row.get("systems")?,
        checks_done: row.get("checks_done")?,
        checks_total: row.get("checks_total")?,
    })
}

fn row_to_item(row: &Row) -> rusqlite::Result<GameItem> {
    Ok(GameItem {
        id: row.get("id")?,
        game_id: row.get("game_id")?,
        kind: row.get("kind")?,
        title: row.get("title")?,
        body: row.get("body")?,
        status: row.get("status")?,
        severity: row.get("severity")?,
        asset_id: row.get("asset_id")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn get_game(conn: &Connection, id: &str) -> AppResult<Game> {
    Ok(conn.query_row(
        &format!("{SELECT_GAME} WHERE g.id = ?1"),
        params![id],
        row_to_game,
    )?)
}

fn get_item(conn: &Connection, id: &str) -> AppResult<GameItem> {
    Ok(conn.query_row(
        "SELECT * FROM game_items WHERE id = ?1",
        params![id],
        row_to_item,
    )?)
}

fn clean_place(place: &Option<String>) -> Option<String> {
    place
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(str::to_string)
}

fn save_game_impl(conn: &Connection, input: &GameInput) -> AppResult<Game> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("El juego necesita un nombre.".into()));
    }
    let place = clean_place(&input.place_id);
    if place
        .as_deref()
        .is_some_and(|p| !p.chars().all(|c| c.is_ascii_digit()))
    {
        return Err(AppError::Validation("El Place ID son solo números.".into()));
    }
    let id = match &input.id {
        Some(id) => {
            let changed = conn.execute(
                "UPDATE games SET name = ?1, place_id = ?2, notes = ?3 WHERE id = ?4",
                params![name, place, input.notes, id],
            )?;
            if changed == 0 {
                return Err(AppError::NotFound("Ese juego ya no existe.".into()));
            }
            id.clone()
        }
        None => {
            let id = new_id();
            let tx = conn.unchecked_transaction()?;
            tx.execute(
                "INSERT INTO games (id, name, place_id, notes, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, name, place, input.notes, now()],
            )?;
            for title in PUBLISH_CHECKS {
                let check = GameItemInput {
                    id: None,
                    game_id: id.clone(),
                    kind: "check".into(),
                    title: title.into(),
                    body: String::new(),
                    status: "open".into(),
                    severity: "medium".into(),
                    asset_id: String::new(),
                };
                insert_item(&tx, &check, title)?;
            }
            tx.commit()?;
            id
        }
    };
    get_game(conn, &id)
}

fn insert_item(conn: &Connection, input: &GameItemInput, title: &str) -> rusqlite::Result<String> {
    let id = new_id();
    conn.execute(
        "INSERT INTO game_items
            (id, game_id, kind, title, body, status, severity, asset_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)",
        params![
            id,
            input.game_id,
            input.kind,
            title,
            input.body,
            input.status,
            input.severity,
            input.asset_id,
            now()
        ],
    )?;
    Ok(id)
}

fn save_item_impl(conn: &Connection, input: &GameItemInput) -> AppResult<GameItem> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("Falta el título.".into()));
    }
    if !KINDS.contains(&input.kind.as_str()) {
        return Err(AppError::Validation("Tipo desconocido.".into()));
    }
    if !["open", "done"].contains(&input.status.as_str()) {
        return Err(AppError::Validation("Estado desconocido.".into()));
    }
    let asset_id = input.asset_id.trim();
    if !asset_id.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::Validation("El Asset ID son solo números.".into()));
    }
    get_game(conn, &input.game_id)?;
    let input = &GameItemInput {
        asset_id: asset_id.to_string(),
        ..input.clone()
    };
    let id = match &input.id {
        Some(id) => {
            let changed = conn.execute(
                "UPDATE game_items
                 SET title = ?1, body = ?2, status = ?3, severity = ?4, asset_id = ?5, updated_at = ?6
                 WHERE id = ?7",
                params![
                    title,
                    input.body,
                    input.status,
                    input.severity,
                    input.asset_id,
                    now(),
                    id
                ],
            )?;
            if changed == 0 {
                return Err(AppError::NotFound("Ese elemento ya no existe.".into()));
            }
            id.clone()
        }
        None => insert_item(conn, input, title)?,
    };
    get_item(conn, &id)
}

fn list_items_impl(conn: &Connection, game_id: &str) -> AppResult<Vec<GameItem>> {
    let mut stmt =
        conn.prepare("SELECT * FROM game_items WHERE game_id = ?1 ORDER BY created_at, rowid")?;
    let rows = stmt.query_map(params![game_id], row_to_item)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Compares two scans by script fingerprint.
fn diff(
    previous: Option<&ScanData>,
    current: &ScanData,
) -> (Vec<String>, Vec<String>, Vec<String>) {
    let Some(previous) = previous else {
        return (Vec::new(), Vec::new(), Vec::new());
    };
    let old: HashMap<&str, &str> = previous
        .scripts
        .iter()
        .map(|s| (s.path.as_str(), s.hash.as_str()))
        .collect();
    let new: HashMap<&str, &str> = current
        .scripts
        .iter()
        .map(|s| (s.path.as_str(), s.hash.as_str()))
        .collect();
    let mut added: Vec<String> = new
        .keys()
        .filter(|p| !old.contains_key(*p))
        .map(|p| p.to_string())
        .collect();
    let mut changed: Vec<String> = new
        .iter()
        .filter(|(p, h)| old.get(*p).is_some_and(|o| o != *h))
        .map(|(p, _)| p.to_string())
        .collect();
    let mut removed: Vec<String> = old
        .keys()
        .filter(|p| !new.contains_key(*p))
        .map(|p| p.to_string())
        .collect();
    added.sort();
    changed.sort();
    removed.sort();
    (added, changed, removed)
}

fn latest_scan(
    conn: &Connection,
    game_id: &str,
    skip: usize,
) -> AppResult<Option<(String, ScanData)>> {
    let mut stmt = conn.prepare(
        "SELECT scanned_at, data FROM game_scans WHERE game_id = ?1
         ORDER BY scanned_at DESC, rowid DESC LIMIT 1 OFFSET ?2",
    )?;
    let row = stmt
        .query_map(params![game_id, skip as i64], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .next()
        .transpose()?;
    Ok(row.and_then(|(at, data)| serde_json::from_str(&data).ok().map(|d| (at, d))))
}

fn store_scan(conn: &Connection, game_id: &str, data: ScanData) -> AppResult<ScanResult> {
    let previous = latest_scan(conn, game_id, 0)?;
    let scanned_at = now();
    let (added, changed, removed) = diff(previous.as_ref().map(|(_, d)| d), &data);
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO game_scans (id, game_id, scanned_at, data) VALUES (?1, ?2, ?3, ?4)",
        params![
            new_id(),
            game_id,
            scanned_at,
            serde_json::to_string(&data).map_err(|e| AppError::Validation(e.to_string()))?
        ],
    )?;
    tx.execute(
        "DELETE FROM game_scans WHERE game_id = ?1 AND id NOT IN (
            SELECT id FROM game_scans WHERE game_id = ?1
            ORDER BY scanned_at DESC, rowid DESC LIMIT ?2)",
        params![game_id, KEEP_SCANS],
    )?;
    tx.commit()?;
    Ok(ScanResult {
        previous_at: previous.map(|(at, _)| at),
        scanned_at,
        data,
        added,
        changed,
        removed,
    })
}

fn last_scan_impl(conn: &Connection, game_id: &str) -> AppResult<Option<ScanResult>> {
    let Some((scanned_at, data)) = latest_scan(conn, game_id, 0)? else {
        return Ok(None);
    };
    let previous = latest_scan(conn, game_id, 1)?;
    let (added, changed, removed) = diff(previous.as_ref().map(|(_, d)| d), &data);
    Ok(Some(ScanResult {
        previous_at: previous.map(|(at, _)| at),
        scanned_at,
        data,
        added,
        changed,
        removed,
    }))
}

#[tauri::command]
pub fn list_games(db: State<DbConnection>) -> AppResult<Vec<Game>> {
    let conn = db.lock();
    let mut stmt = conn.prepare(&format!("{SELECT_GAME} ORDER BY g.created_at, g.rowid"))?;
    let rows = stmt.query_map([], row_to_game)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[tauri::command]
pub fn save_game(db: State<DbConnection>, input: GameInput) -> AppResult<Game> {
    save_game_impl(&db.lock(), &input)
}

#[tauri::command]
pub fn delete_game(db: State<DbConnection>, id: String) -> AppResult<()> {
    db.lock()
        .execute("DELETE FROM games WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn list_game_items(db: State<DbConnection>, game_id: String) -> AppResult<Vec<GameItem>> {
    list_items_impl(&db.lock(), &game_id)
}

#[tauri::command]
pub fn save_game_item(db: State<DbConnection>, input: GameItemInput) -> AppResult<GameItem> {
    save_item_impl(&db.lock(), &input)
}

#[tauri::command]
pub fn delete_game_item(db: State<DbConnection>, id: String) -> AppResult<()> {
    db.lock()
        .execute("DELETE FROM game_items WHERE id = ?1", params![id])?;
    Ok(())
}

/// Studios that are open right now. Runs off the UI thread: it starts a process.
#[tauri::command(async)]
pub fn studio_list() -> AppResult<Vec<StudioInfo>> {
    crate::studio::Client::connect()?.studios()
}

/// Reads the game's place in Studio (read-only) and stores the result.
#[tauri::command(async)]
pub fn studio_scan(db: State<DbConnection>, game_id: String) -> AppResult<ScanResult> {
    let place = get_game(&db.lock(), &game_id)?.place_id;
    // The connection lock is not held while Studio answers.
    let data = crate::studio::scan(place.as_deref())?;
    store_scan(&db.lock(), &game_id, data)
}

#[tauri::command]
pub fn last_scan(db: State<DbConnection>, game_id: String) -> AppResult<Option<ScanResult>> {
    last_scan_impl(&db.lock(), &game_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::conn;
    use crate::db::models::{Finding, RemoteInfo, ScriptInfo};

    fn game(conn: &Connection) -> Game {
        save_game_impl(
            conn,
            &GameInput {
                id: None,
                name: " Kamehouse ".into(),
                place_id: Some("83172652744161".into()),
                notes: String::new(),
            },
        )
        .unwrap()
    }

    fn scan(hashes: &[(&str, &str)]) -> ScanData {
        ScanData {
            studio_name: "kamehouse".into(),
            place_id: Some("83172652744161".into()),
            truncated: false,
            scripts: hashes
                .iter()
                .map(|(path, hash)| ScriptInfo {
                    path: path.to_string(),
                    class_name: "Script".into(),
                    lines: 10,
                    hash: hash.to_string(),
                })
                .collect(),
            remotes: vec![RemoteInfo {
                path: "ReplicatedStorage.Hit".into(),
                class_name: "RemoteEvent".into(),
                used: true,
            }],
            asset_refs: vec![],
            remote_links: vec![],
            findings: vec![Finding {
                path: "A.B".into(),
                line: Some(3),
                rule: "deprecated-wait".into(),
                severity: "warning".into(),
            }],
        }
    }

    #[test]
    fn a_new_game_comes_with_the_publish_checklist() {
        let conn = conn();
        let game = game(&conn);
        assert_eq!(game.name, "Kamehouse");
        assert_eq!(game.checks_total, PUBLISH_CHECKS.len() as i64);
        assert_eq!(game.checks_done, 0);
    }

    #[test]
    fn rejects_bad_input() {
        let conn = conn();
        let bad_place = GameInput {
            id: None,
            name: "X".into(),
            place_id: Some("12ab".into()),
            notes: String::new(),
        };
        assert!(save_game_impl(&conn, &bad_place).is_err());
        let game = game(&conn);
        let item = |kind: &str, title: &str| GameItemInput {
            id: None,
            game_id: game.id.clone(),
            kind: kind.into(),
            title: title.into(),
            body: String::new(),
            status: "open".into(),
            severity: "high".into(),
            asset_id: String::new(),
        };
        assert!(save_item_impl(&conn, &item("bug", "  ")).is_err());
        assert!(save_item_impl(&conn, &item("nope", "x")).is_err());
    }

    #[test]
    fn bugs_are_counted_until_they_are_done() {
        let conn = conn();
        let game = game(&conn);
        let bug = save_item_impl(
            &conn,
            &GameItemInput {
                id: None,
                game_id: game.id.clone(),
                kind: "bug".into(),
                title: "Se cae al respawnear".into(),
                body: String::new(),
                status: "open".into(),
                severity: "high".into(),
                asset_id: String::new(),
            },
        )
        .unwrap();
        assert_eq!(get_game(&conn, &game.id).unwrap().open_bugs, 1);
        save_item_impl(
            &conn,
            &GameItemInput {
                id: Some(bug.id),
                game_id: game.id.clone(),
                kind: "bug".into(),
                title: bug.title,
                body: String::new(),
                status: "done".into(),
                severity: "high".into(),
                asset_id: String::new(),
            },
        )
        .unwrap();
        assert_eq!(get_game(&conn, &game.id).unwrap().open_bugs, 0);
    }

    #[test]
    fn scans_are_compared_with_the_previous_one_and_trimmed() {
        let conn = conn();
        let game = game(&conn);
        let first = store_scan(&conn, &game.id, scan(&[("A", "1"), ("B", "1")])).unwrap();
        assert!(first.added.is_empty() && first.changed.is_empty());
        let second = store_scan(&conn, &game.id, scan(&[("A", "2"), ("C", "1")])).unwrap();
        assert_eq!(second.added, ["C"]);
        assert_eq!(second.changed, ["A"]);
        assert_eq!(second.removed, ["B"]);
        let again = last_scan_impl(&conn, &game.id).unwrap().unwrap();
        assert_eq!(again.changed, ["A"]);
        for i in 0..(KEEP_SCANS + 3) {
            store_scan(&conn, &game.id, scan(&[("A", &i.to_string())])).unwrap();
        }
        let kept: i64 = conn
            .query_row("SELECT COUNT(*) FROM game_scans", [], |r| r.get(0))
            .unwrap();
        assert_eq!(kept, KEEP_SCANS);
    }

    #[test]
    fn deleting_a_game_removes_its_items_and_scans() {
        let conn = conn();
        let game = game(&conn);
        store_scan(&conn, &game.id, scan(&[("A", "1")])).unwrap();
        conn.execute("DELETE FROM games WHERE id = ?1", params![game.id])
            .unwrap();
        for table in ["game_items", "game_scans"] {
            let left: i64 = conn
                .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
                .unwrap();
            assert_eq!(left, 0, "{table}");
        }
    }
}
