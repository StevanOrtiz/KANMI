pub mod analytics;
pub mod backgrounds;
pub mod backup;
pub mod checklist;
pub mod data;
pub mod games;
pub mod payments;
pub mod projects;
pub mod quick_capture;
pub mod references;
pub mod reminders;
pub mod settings;

#[cfg(test)]
pub mod testing {
    use crate::db::models::ProjectInput;
    use rusqlite::Connection;

    pub fn conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::schema::migrate(&conn).unwrap();
        conn
    }

    pub fn sandbox() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("cs-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        crate::db::init_app_root_for_test(dir.clone());
        dir
    }

    pub fn input() -> ProjectInput {
        ProjectInput {
            name: "Isla Volcanica".into(),
            client: "ClienteX".into(),
            map_type: "Roblox map".into(),
            visual_style: "low-poly".into(),
            size: "medium".into(),
            difficulty: "medium".into(),
            status: "in_progress".into(),
            priority: "high".into(),
            client_update_interval_days: 3,
            total_price: 1000.0,
            upfront_percent: 50.0,
            currency: "USD".into(),
            exchange_rate: 1.0,
            estimated_delivery_date: Some("2026-12-20".into()),
            short_description: Some("Prueba".into()),
            client_contact: None,
        }
    }
}
