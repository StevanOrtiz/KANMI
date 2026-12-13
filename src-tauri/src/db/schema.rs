use rusqlite::Connection;

/// Current schema version. Bump this and add a branch in `migrate` when the
/// schema changes so existing installs upgrade in place instead of losing data.
const SCHEMA_VERSION: i64 = 4;

pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("PRAGMA foreign_keys = ON;")?;

    let current_version: i64 =
        conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

    if current_version < 1 {
        create_v1(conn)?;
    }
    if current_version < 2 {
        create_v2(conn)?;
    }
    if current_version < 3 {
        create_v3(conn)?;
    }
    if current_version < 4 {
        create_v4(conn)?;
    }

    conn.execute_batch(&format!("PRAGMA user_version = {SCHEMA_VERSION};"))?;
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
                                            'waiting_payment',
                                            'in_progress',
                                            'in_revision',
                                            'delivered',
                                            'post_delivery_support',
                                            'completed'
                                         )),
            priority                    TEXT NOT NULL CHECK (priority IN ('low','medium','high')),
            client_update_interval_days INTEGER NOT NULL CHECK (client_update_interval_days IN (2,3,4,5)),
            total_price                 REAL NOT NULL DEFAULT 0,
            upfront_price                REAL NOT NULL DEFAULT 0,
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
                                'hourly_focus',
                                'client_update_due',
                                'client_update_overdue',
                                'client_update_sent'
                             )),
            triggered_at    TEXT NOT NULL,
            acknowledged_at TEXT
        );

        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_project_references_project_id
            ON project_references(project_id);
        CREATE INDEX IF NOT EXISTS idx_project_status_history_project_id
            ON project_status_history(project_id);
        CREATE INDEX IF NOT EXISTS idx_reminders_log_project_id
            ON reminders_log(project_id);
        CREATE INDEX IF NOT EXISTS idx_projects_status
            ON projects(status);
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

        CREATE INDEX IF NOT EXISTS idx_quick_captures_resolved_at
            ON quick_captures(resolved_at);

        -- SQLite CHECK constraints can't be altered in place, so widening
        -- reminders_log.type (to add 'focus_session_complete', for the
        -- Pomodoro/Modo Enfoque reminder) means recreating the table.
        CREATE TABLE reminders_log_v3 (
            id              TEXT PRIMARY KEY,
            project_id      TEXT REFERENCES projects(id) ON DELETE CASCADE,
            type            TEXT NOT NULL CHECK (type IN (
                                'hourly_focus',
                                'client_update_due',
                                'client_update_overdue',
                                'client_update_sent',
                                'focus_session_complete'
                             )),
            triggered_at    TEXT NOT NULL,
            acknowledged_at TEXT
        );
        INSERT INTO reminders_log_v3 SELECT * FROM reminders_log;
        DROP TABLE reminders_log;
        ALTER TABLE reminders_log_v3 RENAME TO reminders_log;
        CREATE INDEX IF NOT EXISTS idx_reminders_log_project_id
            ON reminders_log(project_id);
        ",
    )
}

/// Tasks get a description, a due date and an hour estimate so an external
/// planner (the Commission Suite MCP server) can create fully-specified steps.
/// Idempotent: the MCP server applies the same migration, and an older app
/// build resets `user_version` to 3 on launch, so the columns may already exist.
fn create_v4(conn: &Connection) -> rusqlite::Result<()> {
    let existing: Vec<String> = conn
        .prepare("PRAGMA table_info(project_checklist_items)")?
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<rusqlite::Result<_>>()?;
    for (col, ty) in [
        ("description", "TEXT"),
        ("due_date", "TEXT"),
        ("estimate_hours", "REAL"),
    ] {
        if !existing.iter().any(|c| c == col) {
            conn.execute_batch(&format!(
                "ALTER TABLE project_checklist_items ADD COLUMN {col} {ty};"
            ))?;
        }
    }
    Ok(())
}

/// Seeded on every new project so the big task doesn't sit there as one
/// intimidating blob — breaking it into small steps is the whole point.
pub const DEFAULT_CHECKLIST_TEMPLATE: [&str; 7] = [
    "Blockout",
    "Assets",
    "Texturizado",
    "Iluminación",
    "Optimización",
    "Exportar",
    "Entrega",
];
