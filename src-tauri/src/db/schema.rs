use crate::rules::rules;
use rusqlite::{params, Connection};

/// Bump this and add an entry to `MIGRATIONS` when the schema changes.
pub const SCHEMA_VERSION: i64 = 6;

type Migration = fn(&Connection) -> rusqlite::Result<()>;

const MIGRATIONS: [Migration; SCHEMA_VERSION as usize] = [
    create_v1, create_v2, create_v3, create_v4, create_v5, create_v6,
];

/// Each step runs in its own transaction together with its version bump, so a
/// crash halfway leaves the database exactly at the previous version.
pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("PRAGMA foreign_keys = ON;")?;
    let current: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

    for (index, migration) in MIGRATIONS.iter().enumerate() {
        let version = index as i64 + 1;
        if current >= version {
            continue;
        }
        let tx = conn.unchecked_transaction()?;
        migration(&tx)?;
        tx.execute_batch(&format!("PRAGMA user_version = {version};"))?;
        tx.commit()?;
    }
    Ok(())
}

fn create_v1(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS projects (
            id                          TEXT PRIMARY KEY,
            name                        TEXT NOT NULL,
            client                      TEXT NOT NULL,
            map_type                    TEXT NOT NULL DEFAULT '',
            visual_style                TEXT NOT NULL DEFAULT '',
            size                        TEXT NOT NULL CHECK (size IN ('small','medium','large','xo')),
            difficulty                  TEXT NOT NULL,
            status                      TEXT NOT NULL CHECK (status IN (
                                            'waiting_payment','in_progress','in_revision',
                                            'delivered','post_delivery_support','completed')),
            priority                    TEXT NOT NULL CHECK (priority IN ('low','medium','high')),
            client_update_interval_days INTEGER NOT NULL CHECK (client_update_interval_days IN (2,3,4,5)),
            total_price                 REAL NOT NULL DEFAULT 0,
            upfront_price               REAL NOT NULL DEFAULT 0,
            estimated_delivery_date     TEXT,
            short_description           TEXT,
            client_contact              TEXT,
            created_at                  TEXT NOT NULL,
            updated_at                  TEXT NOT NULL,
            completed_at                TEXT,
            last_client_update_at       TEXT,
            next_client_update_due_at   TEXT
        );
        CREATE TABLE IF NOT EXISTS project_references (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            file_path   TEXT NOT NULL,
            file_type   TEXT NOT NULL,
            added_at    TEXT NOT NULL,
            source      TEXT NOT NULL CHECK (source IN ('clipboard','upload'))
        );
        CREATE TABLE IF NOT EXISTS project_status_history (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            status      TEXT NOT NULL,
            changed_at  TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reminders_log (
            id              TEXT PRIMARY KEY,
            project_id      TEXT REFERENCES projects(id) ON DELETE CASCADE,
            type            TEXT NOT NULL CHECK (type IN (
                                'hourly_focus','client_update_due',
                                'client_update_overdue','client_update_sent')),
            triggered_at    TEXT NOT NULL,
            acknowledged_at TEXT
        );
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_project_references_project_id ON project_references(project_id);
        CREATE INDEX IF NOT EXISTS idx_project_status_history_project_id ON project_status_history(project_id);
        CREATE INDEX IF NOT EXISTS idx_reminders_log_project_id ON reminders_log(project_id);
        CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
        ",
    )
}

fn create_v2(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS project_checklist_items (
            id           TEXT PRIMARY KEY,
            project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            label        TEXT NOT NULL,
            done         INTEGER NOT NULL DEFAULT 0,
            position     INTEGER NOT NULL,
            created_at   TEXT NOT NULL,
            completed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_project_checklist_items_project_id
            ON project_checklist_items(project_id);
        ",
    )
}

fn create_v3(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS quick_captures (
            id           TEXT PRIMARY KEY,
            text         TEXT NOT NULL,
            created_at   TEXT NOT NULL,
            project_id   TEXT REFERENCES projects(id) ON DELETE SET NULL,
            resolved_at  TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_quick_captures_resolved_at ON quick_captures(resolved_at);

        -- CHECK constraints can't be altered, so recreate the table to widen it.
        CREATE TABLE reminders_log_v3 (
            id              TEXT PRIMARY KEY,
            project_id      TEXT REFERENCES projects(id) ON DELETE CASCADE,
            type            TEXT NOT NULL CHECK (type IN (
                                'hourly_focus','client_update_due','client_update_overdue',
                                'client_update_sent','focus_session_complete')),
            triggered_at    TEXT NOT NULL,
            acknowledged_at TEXT
        );
        INSERT INTO reminders_log_v3 SELECT * FROM reminders_log;
        DROP TABLE reminders_log;
        ALTER TABLE reminders_log_v3 RENAME TO reminders_log;
        CREATE INDEX IF NOT EXISTS idx_reminders_log_project_id ON reminders_log(project_id);
        ",
    )
}

fn add_columns(conn: &Connection, table: &str, columns: &[(&str, &str)]) -> rusqlite::Result<()> {
    let existing: Vec<String> = conn
        .prepare(&format!("PRAGMA table_info({table})"))?
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<rusqlite::Result<_>>()?;
    for (column, definition) in columns {
        if !existing.iter().any(|c| c == column) {
            conn.execute_batch(&format!(
                "ALTER TABLE {table} ADD COLUMN {column} {definition};"
            ))?;
        }
    }
    Ok(())
}

/// Idempotent: the MCP server applies the same step, and builds older than
/// v0.3 reset `user_version` to 3 or 4 on launch.
fn create_v4(conn: &Connection) -> rusqlite::Result<()> {
    add_columns(
        conn,
        "project_checklist_items",
        &[
            ("description", "TEXT"),
            ("due_date", "TEXT"),
            ("estimate_hours", "REAL"),
        ],
    )
}

/// v6: the Roblox game hub (games, their systems/bugs/notes/releases/checks and Studio scans).
fn create_v6(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS games (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            place_id    TEXT,
            notes       TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS game_items (
            id          TEXT PRIMARY KEY,
            game_id     TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            kind        TEXT NOT NULL CHECK (kind IN ('system','bug','idea','release','check','asset')),
            title       TEXT NOT NULL,
            body        TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
            severity    TEXT NOT NULL DEFAULT 'medium',
            asset_id    TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_game_items_game ON game_items(game_id, kind);
        CREATE TABLE IF NOT EXISTS game_scans (
            id          TEXT PRIMARY KEY,
            game_id     TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            scanned_at  TEXT NOT NULL,
            data        TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_game_scans_game ON game_scans(game_id, scanned_at);
        ",
    )
}

fn create_v5(conn: &Connection) -> rusqlite::Result<()> {
    add_columns(
        conn,
        "projects",
        &[
            ("currency", "TEXT NOT NULL DEFAULT 'USD'"),
            ("exchange_rate", "REAL NOT NULL DEFAULT 1"),
            ("upfront_percent", "REAL NOT NULL DEFAULT 50"),
            ("deleted_at", "TEXT"),
            ("client_id", "TEXT"),
        ],
    )?;
    add_columns(conn, "project_checklist_items", &[("parent_id", "TEXT")])?;

    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS payments (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            amount      REAL NOT NULL,
            currency    TEXT NOT NULL,
            paid_at     TEXT NOT NULL,
            method      TEXT NOT NULL DEFAULT '',
            note        TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS checklist_templates (
            id    TEXT PRIMARY KEY,
            name  TEXT NOT NULL,
            items TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS time_entries (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            step_id     TEXT,
            seconds     INTEGER NOT NULL,
            started_at  TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS clients (
            id      TEXT PRIMARY KEY,
            name    TEXT NOT NULL UNIQUE COLLATE NOCASE,
            contact TEXT NOT NULL DEFAULT '',
            notes   TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS tags (
            id   TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE COLLATE NOCASE
        );
        CREATE TABLE IF NOT EXISTS project_tags (
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            tag_id     TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            PRIMARY KEY (project_id, tag_id)
        );
        CREATE INDEX IF NOT EXISTS idx_payments_project_id ON payments(project_id);
        CREATE INDEX IF NOT EXISTS idx_time_entries_project_id ON time_entries(project_id);
        CREATE INDEX IF NOT EXISTS idx_projects_due_date ON projects(estimated_delivery_date);
        CREATE INDEX IF NOT EXISTS idx_reminders_log_project_time
            ON reminders_log(project_id, triggered_at);
        ",
    )?;

    normalize_legacy_data(conn)?;

    let templates: [(&str, Vec<String>); 3] = [
        ("Modelado 3D", rules().default_checklist.clone()),
        (
            "Ilustración",
            [
                "Boceto",
                "Línea",
                "Color base",
                "Sombras y luces",
                "Detalles",
                "Entrega",
            ]
            .map(String::from)
            .to_vec(),
        ),
        (
            "Animación",
            [
                "Storyboard",
                "Blocking",
                "Spline",
                "Pulido",
                "Render",
                "Entrega",
            ]
            .map(String::from)
            .to_vec(),
        ),
    ];
    let count: i64 =
        conn.query_row("SELECT COUNT(*) FROM checklist_templates", [], |r| r.get(0))?;
    if count == 0 {
        for (name, items) in templates {
            let json = serde_json::to_string(&items).unwrap_or_else(|_| "[]".into());
            conn.execute(
                "INSERT INTO checklist_templates (id, name, items) VALUES (?1, ?2, ?3)",
                params![crate::db::new_id(), name, json],
            )?;
        }
    }
    Ok(())
}

/// Data fixes for rows written by older builds. Also run after restoring an
/// old backup; safe to run repeatedly.
pub fn normalize_legacy_data(conn: &Connection) -> rusqlite::Result<()> {
    // Dates were stored as UTC midnight, which showed up one day early west of
    // Greenwich. Calendar dates are now plain YYYY-MM-DD.
    conn.execute_batch(
        "
        UPDATE projects SET estimated_delivery_date = substr(estimated_delivery_date, 1, 10)
            WHERE length(estimated_delivery_date) > 10;
        UPDATE project_checklist_items SET due_date = substr(due_date, 1, 10)
            WHERE length(due_date) > 10;

        UPDATE projects SET difficulty = CASE
            WHEN lower(trim(difficulty)) IN ('easy','facil','fácil','baja','low') THEN 'easy'
            WHEN lower(trim(difficulty)) IN ('hard','dificil','difícil','alta','high') THEN 'hard'
            ELSE 'medium' END
        WHERE difficulty NOT IN ('easy','medium','hard');
        ",
    )?;

    let references: Vec<(String, String)> = conn
        .prepare("SELECT id, file_path FROM project_references")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for (id, path) in references {
        conn.execute(
            "UPDATE project_references SET file_path = ?1 WHERE id = ?2",
            params![crate::db::to_relative(&path), id],
        )?;
    }

    link_clients(conn)
}

/// Gives every project a `clients` row matching its client name.
pub fn link_clients(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "
        INSERT OR IGNORE INTO clients (id, name)
            SELECT lower(hex(randomblob(16))), trim(client) FROM projects
            WHERE trim(client) != '' GROUP BY lower(trim(client));
        UPDATE projects SET client_id =
            (SELECT c.id FROM clients c WHERE c.name = trim(projects.client) COLLATE NOCASE);
        ",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The release before the game hub: its data survives and the new tables appear.
    #[test]
    fn upgrading_from_v5_keeps_projects_and_adds_the_game_tables() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        conn.execute_batch(
            "DROP TABLE game_scans; DROP TABLE game_items; DROP TABLE games;
             PRAGMA user_version = 5;
             INSERT INTO projects (id,name,client,size,difficulty,status,priority,
                client_update_interval_days,total_price,upfront_price,created_at,updated_at)
             VALUES ('p1','Isla','Laura','medium','medium','in_progress','high',3,300,150,
                '2026-12-01T00:00:00Z','2026-12-01T00:00:00Z');",
        )
        .unwrap();

        migrate(&conn).unwrap();

        let kept: i64 = conn
            .query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))
            .unwrap();
        assert_eq!(kept, 1);
        conn.execute(
            "INSERT INTO games (id,name,created_at) VALUES ('g1','Kamehouse','2026-12-01')",
            [],
        )
        .unwrap();
    }

    /// A database as written by the first release, migrated to the latest.
    #[test]
    fn migrates_a_v1_database_keeping_and_fixing_its_data() {
        let conn = Connection::open_in_memory().unwrap();
        create_v1(&conn).unwrap();
        conn.execute_batch(
            r"
            PRAGMA user_version = 1;
            INSERT INTO projects (id,name,client,size,difficulty,status,priority,
                client_update_interval_days,total_price,upfront_price,estimated_delivery_date,
                created_at,updated_at)
            VALUES ('p1','Isla','Laura','medium','Difícil','in_progress','high',3,300,150,
                '2026-12-20T00:00:00.000Z','2026-12-01T00:00:00+00:00','2026-12-01T00:00:00+00:00');
            INSERT INTO project_references VALUES
                ('r1','p1','C:\data\projects\p1\references\a.png','png','2026-12-01','upload');
            ",
        )
        .unwrap();

        migrate(&conn).unwrap();

        let (date, difficulty, client_id, currency): (String, String, String, String) = conn
            .query_row(
                "SELECT estimated_delivery_date, difficulty, client_id, currency FROM projects",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(date, "2026-12-20");
        assert_eq!(difficulty, "hard");
        assert_eq!(currency, "USD");
        assert!(!client_id.is_empty());
        let path: String = conn
            .query_row("SELECT file_path FROM project_references", [], |r| r.get(0))
            .unwrap();
        assert_eq!(path, "projects/p1/references/a.png");
    }

    #[test]
    fn migrating_twice_is_a_no_op() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);
    }
}
