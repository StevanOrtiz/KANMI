use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub client: String,
    pub map_type: String,
    pub visual_style: String,
    pub size: String,
    pub difficulty: String,
    pub status: String,
    pub priority: String,
    pub client_update_interval_days: i64,
    pub total_price: f64,
    pub upfront_price: f64,
    pub estimated_delivery_date: Option<String>,
    pub short_description: Option<String>,
    pub client_contact: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub completed_at: Option<String>,
    pub last_client_update_at: Option<String>,
    pub next_client_update_due_at: Option<String>,
}

/// Fields the user actually fills in on the create/edit form.
/// `upfront_price`, timestamps and the due-date are always derived server-side.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInput {
    pub name: String,
    pub client: String,
    pub map_type: String,
    pub visual_style: String,
    pub size: String,
    pub difficulty: String,
    pub status: String,
    pub priority: String,
    pub client_update_interval_days: i64,
    pub total_price: f64,
    pub estimated_delivery_date: Option<String>,
    pub short_description: Option<String>,
    pub client_contact: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectReference {
    pub id: String,
    pub project_id: String,
    pub file_path: String,
    pub file_type: String,
    pub added_at: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectStatusHistoryEntry {
    pub id: String,
    pub project_id: String,
    pub status: String,
    pub changed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChecklistItem {
    pub id: String,
    pub project_id: String,
    pub label: String,
    pub done: bool,
    pub position: i64,
    pub created_at: String,
    pub completed_at: Option<String>,
    pub description: Option<String>,
    pub due_date: Option<String>,
    pub estimate_hours: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickCapture {
    pub id: String,
    pub text: String,
    pub created_at: String,
    pub project_id: Option<String>,
    pub resolved_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderLogEntry {
    pub id: String,
    pub project_id: Option<String>,
    #[serde(rename = "type")]
    pub kind: String,
    pub triggered_at: String,
    pub acknowledged_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyRevenue {
    pub month: String,
    pub amount: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DistributionBucket {
    pub key: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDistribution {
    pub by_status: Vec<DistributionBucket>,
    pub by_size: Vec<DistributionBucket>,
    pub by_difficulty: Vec<DistributionBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveryTimeStats {
    pub avg_estimated_days: Option<f64>,
    pub avg_actual_days: Option<f64>,
    pub sample_size: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientRevenue {
    pub client: String,
    pub amount: f64,
}
