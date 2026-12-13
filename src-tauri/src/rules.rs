//! Business constants shared with the frontend and the MCP server
//! (`shared/rules.json`), so the three never drift apart.
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rules {
    pub statuses: Vec<String>,
    pub sizes: Vec<String>,
    pub difficulties: Vec<String>,
    pub priorities: Vec<String>,
    pub update_intervals: Vec<i64>,
    pub default_checklist: Vec<String>,
}

pub fn rules() -> &'static Rules {
    static RULES: OnceLock<Rules> = OnceLock::new();
    RULES.get_or_init(|| {
        // Compile-time asset; `rules_file_parses` guarantees it is valid.
        serde_json::from_str(include_str!("../../shared/rules.json")).expect("invalid rules.json")
    })
}

/// `total_price * percent%`, rounded to cents.
pub fn upfront_price(total_price: f64, percent: f64) -> f64 {
    (total_price * percent).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rules_file_parses() {
        assert_eq!(rules().default_checklist.len(), 7);
    }

    #[test]
    fn upfront_price_uses_the_project_percentage() {
        assert_eq!(upfront_price(1000.0, 50.0), 500.0);
        assert_eq!(upfront_price(99.99, 50.0), 50.0);
        assert_eq!(upfront_price(300.0, 30.0), 90.0);
    }
}
