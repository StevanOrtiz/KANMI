use crate::db::models::{Analytics, ClientRevenue, DistributionBucket, MonthlyRevenue};
use crate::db::DbConnection;
use crate::error::AppResult;
use rusqlite::{params, Connection};
use std::collections::BTreeMap;
use tauri::State;

/// `[from, to]` are calendar dates, both inclusive, matched against the local
/// creation date. `?1`/`?2` may be NULL for an open range.
const IN_RANGE: &str = "p.deleted_at IS NULL
    AND (?1 IS NULL OR date(p.created_at, 'localtime') >= ?1)
    AND (?2 IS NULL OR date(p.created_at, 'localtime') < date(?2, '+1 day'))";

const PAID_IN_RANGE: &str = "p.deleted_at IS NULL
    AND (?1 IS NULL OR pay.paid_at >= ?1) AND (?2 IS NULL OR pay.paid_at < date(?2, '+1 day'))";

type Range<'a> = (Option<&'a str>, Option<&'a str>);

fn buckets(conn: &Connection, column: &str, range: Range) -> AppResult<Vec<DistributionBucket>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT p.{column}, COUNT(*) FROM projects p WHERE {IN_RANGE} GROUP BY p.{column} ORDER BY 2 DESC"
    ))?;
    let rows = stmt.query_map(params![range.0, range.1], |r| {
        Ok(DistributionBucket {
            key: r.get(0)?,
            count: r.get(1)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn pairs(conn: &Connection, sql: &str, range: Range) -> AppResult<Vec<(String, f64)>> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(params![range.0, range.1], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn analytics_impl(conn: &Connection, range: Range) -> AppResult<Analytics> {
    let (billed, average_ticket): (f64, f64) = conn.query_row(
        &format!(
            "SELECT COALESCE(SUM(p.total_price * p.exchange_rate), 0),
                    COALESCE(AVG(p.total_price * p.exchange_rate), 0)
             FROM projects p WHERE {IN_RANGE}"
        ),
        params![range.0, range.1],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let collected: f64 = conn.query_row(
        &format!(
            "SELECT COALESCE(SUM(pay.amount * p.exchange_rate), 0)
             FROM payments pay JOIN projects p ON p.id = pay.project_id WHERE {PAID_IN_RANGE}"
        ),
        params![range.0, range.1],
        |r| r.get(0),
    )?;
    // Price per tracked hour, over the projects that have tracked time.
    let hourly_rate: Option<f64> = conn.query_row(
        &format!(
            "SELECT SUM(price) / NULLIF(SUM(seconds) / 3600.0, 0) FROM (
                SELECT p.total_price * p.exchange_rate AS price, SUM(t.seconds) AS seconds
                FROM projects p JOIN time_entries t ON t.project_id = p.id
                WHERE {IN_RANGE} GROUP BY p.id)"
        ),
        params![range.0, range.1],
        |r| r.get(0),
    )?;

    let mut months: BTreeMap<String, (f64, f64)> = BTreeMap::new();
    for (month, amount) in pairs(
        conn,
        &format!(
            "SELECT strftime('%Y-%m', p.created_at, 'localtime'), SUM(p.total_price * p.exchange_rate)
             FROM projects p WHERE {IN_RANGE} GROUP BY 1"
        ),
        range,
    )? {
        months.entry(month).or_default().0 = amount;
    }
    for (month, amount) in pairs(
        conn,
        &format!(
            "SELECT substr(pay.paid_at, 1, 7), SUM(pay.amount * p.exchange_rate)
             FROM payments pay JOIN projects p ON p.id = pay.project_id
             WHERE {PAID_IN_RANGE} GROUP BY 1"
        ),
        range,
    )? {
        months.entry(month).or_default().1 = amount;
    }

    let revenue_by_client = pairs(
        conn,
        &format!(
            "SELECT p.client, SUM(p.total_price * p.exchange_rate) FROM projects p
             WHERE {IN_RANGE} GROUP BY p.client ORDER BY 2 DESC LIMIT 10"
        ),
        range,
    )?
    .into_iter()
    .map(|(client, amount)| ClientRevenue { client, amount })
    .collect();

    let (avg_estimated_days, avg_actual_days, delivery_sample) = conn.query_row(
        &format!(
            "SELECT AVG(julianday(p.estimated_delivery_date) - julianday(date(p.created_at, 'localtime'))),
                    AVG(julianday(date(p.completed_at, 'localtime')) - julianday(date(p.created_at, 'localtime'))),
                    COUNT(*)
             FROM projects p
             WHERE p.completed_at IS NOT NULL AND p.estimated_delivery_date IS NOT NULL AND {IN_RANGE}"
        ),
        params![range.0, range.1],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;

    Ok(Analytics {
        billed,
        collected,
        average_ticket,
        hourly_rate,
        revenue_by_month: months
            .into_iter()
            .map(|(month, (billed, collected))| MonthlyRevenue {
                month,
                billed,
                collected,
            })
            .collect(),
        by_status: buckets(conn, "status", range)?,
        by_size: buckets(conn, "size", range)?,
        by_difficulty: buckets(conn, "difficulty", range)?,
        revenue_by_client,
        avg_estimated_days,
        avg_actual_days,
        delivery_sample,
    })
}

/// Quotes a CSV field; a leading `=+-@` is neutralized so spreadsheets don't
/// run it as a formula.
fn csv_field(value: &str) -> String {
    let guard = if value.starts_with(['=', '+', '-', '@']) {
        "'"
    } else {
        ""
    };
    format!("\"{guard}{}\"", value.replace('"', "\"\""))
}

fn csv_impl(conn: &Connection, range: Range, completed_only: bool) -> AppResult<String> {
    let extra = if completed_only {
        "AND p.status = 'completed'"
    } else {
        ""
    };
    let mut stmt = conn.prepare(&format!(
        "SELECT p.name, p.client, p.status, date(p.created_at, 'localtime'),
                COALESCE(p.estimated_delivery_date, ''), COALESCE(date(p.completed_at, 'localtime'), ''),
                p.currency, p.total_price,
                (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE project_id = p.id),
                p.exchange_rate
         FROM projects p WHERE {IN_RANGE} {extra} ORDER BY p.created_at"
    ))?;
    // BOM so Excel reads the accents.
    let mut out = String::from(
        "\u{feff}Proyecto,Cliente,Estado,Creado,Entrega estimada,Completado,Moneda,Precio,Cobrado,Tasa\r\n",
    );
    let mut rows = stmt.query(params![range.0, range.1])?;
    while let Some(row) = rows.next()? {
        let mut fields = Vec::with_capacity(10);
        for i in 0..7 {
            fields.push(csv_field(&row.get::<_, String>(i)?));
        }
        for i in 7..10 {
            fields.push(row.get::<_, f64>(i)?.to_string());
        }
        out.push_str(&fields.join(","));
        out.push_str("\r\n");
    }
    Ok(out)
}

#[tauri::command]
pub fn analytics(
    db: State<DbConnection>,
    from: Option<String>,
    to: Option<String>,
) -> AppResult<Analytics> {
    analytics_impl(&db.lock(), (from.as_deref(), to.as_deref()))
}

#[tauri::command]
pub fn export_csv(
    db: State<DbConnection>,
    destination_path: String,
    from: Option<String>,
    to: Option<String>,
    completed_only: bool,
) -> AppResult<()> {
    let csv = csv_impl(&db.lock(), (from.as_deref(), to.as_deref()), completed_only)?;
    std::fs::write(destination_path, csv)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::projects::create_project_impl;
    use crate::commands::testing::{conn, input};

    #[test]
    fn range_includes_its_last_day() {
        let conn = conn();
        create_project_impl(&conn, input(), None).unwrap();
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let stats = analytics_impl(&conn, (Some(&today), Some(&today))).unwrap();
        assert_eq!(stats.billed, 1000.0);
        assert_eq!(stats.collected, 0.0);
    }

    #[test]
    fn csv_neutralizes_formulas() {
        assert_eq!(csv_field("=1+1"), "\"'=1+1\"");
        assert_eq!(csv_field("a \"b\""), "\"a \"\"b\"\"\"");
    }
}
