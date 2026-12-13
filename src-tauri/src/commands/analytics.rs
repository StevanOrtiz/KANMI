use crate::db::models::{
    ClientRevenue, DeliveryTimeStats, DistributionBucket, MonthlyRevenue, ProjectDistribution,
};
use crate::db::DbConnection;
use rusqlite::{params, Connection};
use tauri::State;

/// Every analytics query takes an optional `[from, to]` date range (ISO
/// strings), filtered against `created_at` — all commands share the same
/// range so charts stay in sync with each other.
fn date_filter_sql() -> &'static str {
    "(?1 IS NULL OR created_at >= ?1) AND (?2 IS NULL OR created_at <= ?2)"
}

fn revenue_by_month_impl(
    conn: &Connection,
    from: Option<&str>,
    to: Option<&str>,
) -> rusqlite::Result<Vec<MonthlyRevenue>> {
    let sql = format!(
        "SELECT strftime('%Y-%m', created_at) as month, SUM(total_price) as amount
         FROM projects
         WHERE {}
         GROUP BY month
         ORDER BY month ASC",
        date_filter_sql()
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![from, to], |row| {
        Ok(MonthlyRevenue {
            month: row.get(0)?,
            amount: row.get(1)?,
        })
    })?;
    rows.collect()
}

fn distribution_bucket(
    conn: &Connection,
    column: &str,
    from: Option<&str>,
    to: Option<&str>,
) -> rusqlite::Result<Vec<DistributionBucket>> {
    let sql = format!(
        "SELECT {column} as key, COUNT(*) as count
         FROM projects
         WHERE {}
         GROUP BY {column}
         ORDER BY count DESC",
        date_filter_sql()
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![from, to], |row| {
        Ok(DistributionBucket {
            key: row.get(0)?,
            count: row.get(1)?,
        })
    })?;
    rows.collect()
}

fn project_distribution_impl(
    conn: &Connection,
    from: Option<&str>,
    to: Option<&str>,
) -> rusqlite::Result<ProjectDistribution> {
    Ok(ProjectDistribution {
        by_status: distribution_bucket(conn, "status", from, to)?,
        by_size: distribution_bucket(conn, "size", from, to)?,
        by_difficulty: distribution_bucket(conn, "difficulty", from, to)?,
    })
}

fn delivery_time_stats_impl(
    conn: &Connection,
    from: Option<&str>,
    to: Option<&str>,
) -> rusqlite::Result<DeliveryTimeStats> {
    let sql = format!(
        "SELECT
            AVG(julianday(estimated_delivery_date) - julianday(created_at)) as avg_estimated,
            AVG(julianday(completed_at) - julianday(created_at)) as avg_actual,
            COUNT(*) as n
         FROM projects
         WHERE completed_at IS NOT NULL AND estimated_delivery_date IS NOT NULL AND {}",
        date_filter_sql()
    );
    conn.query_row(&sql, params![from, to], |row| {
        Ok(DeliveryTimeStats {
            avg_estimated_days: row.get(0)?,
            avg_actual_days: row.get(1)?,
            sample_size: row.get(2)?,
        })
    })
}

fn revenue_by_client_impl(
    conn: &Connection,
    from: Option<&str>,
    to: Option<&str>,
) -> rusqlite::Result<Vec<ClientRevenue>> {
    let sql = format!(
        "SELECT client, SUM(total_price) as amount
         FROM projects
         WHERE {}
         GROUP BY client
         ORDER BY amount DESC
         LIMIT 10",
        date_filter_sql()
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![from, to], |row| {
        Ok(ClientRevenue {
            client: row.get(0)?,
            amount: row.get(1)?,
        })
    })?;
    rows.collect()
}

#[tauri::command]
pub fn revenue_by_month(
    db: State<DbConnection>,
    from: Option<String>,
    to: Option<String>,
) -> Result<Vec<MonthlyRevenue>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    revenue_by_month_impl(&conn, from.as_deref(), to.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn project_distribution(
    db: State<DbConnection>,
    from: Option<String>,
    to: Option<String>,
) -> Result<ProjectDistribution, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    project_distribution_impl(&conn, from.as_deref(), to.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delivery_time_stats(
    db: State<DbConnection>,
    from: Option<String>,
    to: Option<String>,
) -> Result<DeliveryTimeStats, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delivery_time_stats_impl(&conn, from.as_deref(), to.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn revenue_by_client(
    db: State<DbConnection>,
    from: Option<String>,
    to: Option<String>,
) -> Result<Vec<ClientRevenue>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    revenue_by_client_impl(&conn, from.as_deref(), to.as_deref()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::schema;

    fn setup() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        schema::migrate(&conn).unwrap();
        conn
    }

    #[allow(clippy::too_many_arguments)]
    fn insert_project(
        conn: &Connection,
        id: &str,
        client: &str,
        status: &str,
        size: &str,
        difficulty: &str,
        total_price: f64,
        created_at: &str,
        completed_at: Option<&str>,
        estimated_delivery_date: Option<&str>,
    ) {
        conn.execute(
            "INSERT INTO projects (
                id, name, client, map_type, visual_style, size, difficulty, status, priority,
                client_update_interval_days, total_price, upfront_price, created_at, updated_at,
                completed_at, estimated_delivery_date
            ) VALUES (?1, 'x', ?2, '', '', ?3, ?4, ?5, 'medium', 3, ?6, ?6, ?7, ?7, ?8, ?9)",
            params![
                id,
                client,
                size,
                difficulty,
                status,
                total_price,
                created_at,
                completed_at,
                estimated_delivery_date
            ],
        )
        .unwrap();
    }

    #[test]
    fn revenue_by_month_groups_and_sums() {
        let conn = setup();
        insert_project(&conn, "p1", "A", "in_progress", "medium", "medium", 100.0, "2026-01-05T00:00:00+00:00", None, None);
        insert_project(&conn, "p2", "B", "in_progress", "medium", "medium", 50.0, "2026-01-20T00:00:00+00:00", None, None);
        insert_project(&conn, "p3", "A", "in_progress", "medium", "medium", 200.0, "2026-02-01T00:00:00+00:00", None, None);

        let result = revenue_by_month_impl(&conn, None, None).unwrap();
        assert_eq!(result, vec![
            MonthlyRevenue { month: "2026-01".into(), amount: 150.0 },
            MonthlyRevenue { month: "2026-02".into(), amount: 200.0 },
        ]);
    }

    #[test]
    fn revenue_by_month_respects_date_range() {
        let conn = setup();
        insert_project(&conn, "p1", "A", "in_progress", "medium", "medium", 100.0, "2026-01-05T00:00:00+00:00", None, None);
        insert_project(&conn, "p2", "B", "in_progress", "medium", "medium", 200.0, "2026-02-01T00:00:00+00:00", None, None);

        let result = revenue_by_month_impl(&conn, Some("2026-02-01"), None).unwrap();
        assert_eq!(result, vec![MonthlyRevenue { month: "2026-02".into(), amount: 200.0 }]);
    }

    #[test]
    fn distribution_counts_by_status_size_and_difficulty() {
        let conn = setup();
        insert_project(&conn, "p1", "A", "in_progress", "medium", "hard", 0.0, "2026-01-01T00:00:00+00:00", None, None);
        insert_project(&conn, "p2", "A", "in_progress", "large", "hard", 0.0, "2026-01-01T00:00:00+00:00", None, None);
        insert_project(&conn, "p3", "A", "completed", "medium", "easy", 0.0, "2026-01-01T00:00:00+00:00", None, None);

        let dist = project_distribution_impl(&conn, None, None).unwrap();
        assert_eq!(dist.by_status.iter().find(|b| b.key == "in_progress").unwrap().count, 2);
        assert_eq!(dist.by_status.iter().find(|b| b.key == "completed").unwrap().count, 1);
        assert_eq!(dist.by_size.iter().find(|b| b.key == "medium").unwrap().count, 2);
        assert_eq!(dist.by_difficulty.iter().find(|b| b.key == "hard").unwrap().count, 2);
    }

    #[test]
    fn delivery_time_stats_only_counts_completed_projects_with_an_estimate() {
        let conn = setup();
        // estimated 5 days out, actually took 10
        insert_project(
            &conn, "p1", "A", "completed", "medium", "medium", 0.0,
            "2026-01-01T00:00:00+00:00",
            Some("2026-01-11T00:00:00+00:00"),
            Some("2026-01-06T00:00:00+00:00"),
        );
        // no estimate — excluded from the sample
        insert_project(
            &conn, "p2", "A", "completed", "medium", "medium", 0.0,
            "2026-01-01T00:00:00+00:00",
            Some("2026-01-05T00:00:00+00:00"),
            None,
        );
        // not completed yet — excluded
        insert_project(
            &conn, "p3", "A", "in_progress", "medium", "medium", 0.0,
            "2026-01-01T00:00:00+00:00",
            None,
            Some("2026-01-06T00:00:00+00:00"),
        );

        let stats = delivery_time_stats_impl(&conn, None, None).unwrap();
        assert_eq!(stats.sample_size, 1);
        assert_eq!(stats.avg_estimated_days, Some(5.0));
        assert_eq!(stats.avg_actual_days, Some(10.0));
    }

    #[test]
    fn revenue_by_client_sums_and_orders_descending() {
        let conn = setup();
        insert_project(&conn, "p1", "A", "in_progress", "medium", "medium", 100.0, "2026-01-01T00:00:00+00:00", None, None);
        insert_project(&conn, "p2", "A", "in_progress", "medium", "medium", 50.0, "2026-01-02T00:00:00+00:00", None, None);
        insert_project(&conn, "p3", "B", "in_progress", "medium", "medium", 300.0, "2026-01-02T00:00:00+00:00", None, None);

        let result = revenue_by_client_impl(&conn, None, None).unwrap();
        assert_eq!(result, vec![
            ClientRevenue { client: "B".into(), amount: 300.0 },
            ClientRevenue { client: "A".into(), amount: 150.0 },
        ]);
    }
}
