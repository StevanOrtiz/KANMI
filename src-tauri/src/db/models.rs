//! Types crossing the Rust/TypeScript boundary. `cargo test` regenerates the
//! TypeScript definitions in `src/lib/bindings`.
use serde::{Deserialize, Serialize};
use ts_rs::TS;

macro_rules! model {
    ($(#[$meta:meta])* struct $name:ident { $($field:ident : $ty:ty,)* }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Serialize, Deserialize, TS)]
        #[serde(rename_all = "camelCase")]
        #[ts(export)]
        pub struct $name { $(pub $field: $ty,)* }
    };
}

model!(
    struct Project {
        id: String,
        name: String,
        client: String,
        map_type: String,
        visual_style: String,
        size: String,
        difficulty: String,
        status: String,
        priority: String,
        client_update_interval_days: i64,
        total_price: f64,
        upfront_price: f64,
        upfront_percent: f64,
        currency: String,
        exchange_rate: f64,
        estimated_delivery_date: Option<String>,
        short_description: Option<String>,
        client_contact: Option<String>,
        created_at: String,
        updated_at: String,
        completed_at: Option<String>,
        deleted_at: Option<String>,
        last_client_update_at: Option<String>,
        next_client_update_due_at: Option<String>,
        paid_amount: f64,
        steps_total: i64,
        steps_done: i64,
        tags: Vec<String>,
    }
);

model!(
    /// Fields filled in on the create/edit form; the rest is derived.
    struct ProjectInput {
        name: String,
        client: String,
        map_type: String,
        visual_style: String,
        size: String,
        difficulty: String,
        status: String,
        priority: String,
        client_update_interval_days: i64,
        total_price: f64,
        upfront_percent: f64,
        currency: String,
        exchange_rate: f64,
        estimated_delivery_date: Option<String>,
        short_description: Option<String>,
        client_contact: Option<String>,
    }
);

model!(
    struct ProjectReference {
        id: String,
        project_id: String,
        file_path: String,
        file_type: String,
        added_at: String,
        source: String,
    }
);

model!(
    struct ChecklistItem {
        id: String,
        project_id: String,
        parent_id: Option<String>,
        label: String,
        done: bool,
        position: i64,
        created_at: String,
        completed_at: Option<String>,
        description: Option<String>,
        due_date: Option<String>,
        estimate_hours: Option<f64>,
    }
);

model!(
    struct QuickCapture {
        id: String,
        text: String,
        created_at: String,
        project_id: Option<String>,
        resolved_at: Option<String>,
    }
);

model!(
    struct Payment {
        id: String,
        project_id: String,
        amount: f64,
        currency: String,
        paid_at: String,
        method: String,
        note: String,
    }
);

model!(
    struct PaymentInput {
        project_id: String,
        amount: f64,
        paid_at: String,
        method: String,
        note: String,
    }
);

model!(
    struct ChecklistTemplate {
        id: String,
        name: String,
        items: Vec<String>,
    }
);

model!(
    struct TimeEntry {
        id: String,
        project_id: String,
        step_id: Option<String>,
        seconds: i64,
        started_at: String,
    }
);

model!(
    struct Client {
        id: String,
        name: String,
        contact: String,
        notes: String,
        project_count: i64,
        billed: f64,
    }
);

model!(
    struct Activity {
        id: String,
        kind: String,
        at: String,
        detail: String,
        amount: Option<f64>,
    }
);

model!(
    struct SearchResult {
        project_id: String,
        title: String,
        subtitle: String,
        matched: String,
    }
);

model!(
    struct MonthlyRevenue {
        month: String,
        billed: f64,
        collected: f64,
    }
);

model!(
    struct DistributionBucket {
        key: String,
        count: i64,
    }
);

model!(
    struct ClientRevenue {
        client: String,
        amount: f64,
    }
);

model!(
    struct Analytics {
        billed: f64,
        collected: f64,
        average_ticket: f64,
        hourly_rate: Option<f64>,
        revenue_by_month: Vec<MonthlyRevenue>,
        by_status: Vec<DistributionBucket>,
        by_size: Vec<DistributionBucket>,
        by_difficulty: Vec<DistributionBucket>,
        revenue_by_client: Vec<ClientRevenue>,
        avg_estimated_days: Option<f64>,
        avg_actual_days: Option<f64>,
        delivery_sample: i64,
    }
);

model!(
    struct MoneySummary {
        collected_this_month: f64,
        pending: f64,
    }
);

model!(
    struct BackupPreview {
        exported_at: String,
        projects: i64,
    }
);

model!(
    struct AppInfo {
        version: String,
        shortcut: String,
        shortcut_error: Option<String>,
        autostart: bool,
    }
);

model!(
    struct Game {
        id: String,
        name: String,
        place_id: Option<String>,
        notes: String,
        created_at: String,
        open_bugs: i64,
        systems: i64,
        checks_done: i64,
        checks_total: i64,
    }
);

model!(
    struct GameInput {
        id: Option<String>,
        name: String,
        place_id: Option<String>,
        notes: String,
    }
);

model!(
    struct GameItem {
        id: String,
        game_id: String,
        kind: String,
        title: String,
        body: String,
        status: String,
        severity: String,
        asset_id: String,
        created_at: String,
        updated_at: String,
    }
);

model!(
    struct GameItemInput {
        id: Option<String>,
        game_id: String,
        kind: String,
        title: String,
        body: String,
        status: String,
        severity: String,
        asset_id: String,
    }
);

model!(
    struct StudioInfo {
        id: String,
        name: String,
        place_id: Option<String>,
        mode: String,
    }
);

model!(
    struct ScriptInfo {
        path: String,
        class_name: String,
        lines: i64,
        hash: String,
    }
);

model!(
    struct RemoteInfo {
        path: String,
        class_name: String,
        used: bool,
    }
);

model!(
    struct Finding {
        path: String,
        line: Option<i64>,
        rule: String,
        severity: String,
    }
);

model!(
    struct ScanData {
        studio_name: String,
        place_id: Option<String>,
        truncated: bool,
        scripts: Vec<ScriptInfo>,
        remotes: Vec<RemoteInfo>,
        findings: Vec<Finding>,
        asset_refs: Vec<AssetRef>,
        remote_links: Vec<RemoteLink>,
    }
);

model!(
    struct AssetRef {
        path: String,
        line: Option<i64>,
        asset_id: String,
    }
);

model!(
    struct RemoteLink {
        remote: String,
        script: String,
        role: String,
    }
);

model!(
    struct ScanResult {
        scanned_at: String,
        previous_at: Option<String>,
        data: ScanData,
        added: Vec<String>,
        changed: Vec<String>,
        removed: Vec<String>,
    }
);

model!(
    struct ModelReport {
        name: String,
        triangles: i64,
        meshes: i64,
        materials: i64,
        textures: i64,
        largest_texture: i64,
        width: f64,
        height: f64,
        depth: f64,
        findings: Vec<Finding>,
    }
);

model!(
    struct FolderEntry {
        file: String,
        report: Option<ModelReport>,
        error: Option<String>,
    }
);

model!(
    struct ImageResult {
        file: String,
        output: Option<String>,
        width: i64,
        height: i64,
        error: Option<String>,
    }
);

model!(
    struct RenameItem {
        from: String,
        to: String,
    }
);

model!(
    struct RenameOutcome {
        from: String,
        to: String,
        error: Option<String>,
    }
);
