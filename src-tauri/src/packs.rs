//! Checklist packs by kind of commission (`shared/packs.json`), shared with
//! the frontend so the picker and the created checklist always agree.
use serde::Deserialize;
use std::sync::OnceLock;

/// Template ids that start with this prefix are built-in packs.
pub const PREFIX: &str = "pack:";

#[derive(Debug, Deserialize)]
pub struct Step {
    pub es: String,
    pub h: f64,
    #[serde(default)]
    pub c: Vec<Step>,
}

#[derive(Debug, Deserialize)]
pub struct Pack {
    pub id: String,
    pub steps: Vec<Step>,
}

#[derive(Debug, Deserialize)]
struct Catalog {
    packs: Vec<Pack>,
}

fn catalog() -> &'static Catalog {
    static CATALOG: OnceLock<Catalog> = OnceLock::new();
    CATALOG.get_or_init(|| {
        // Compile-time asset; `catalog_parses` guarantees it is valid.
        serde_json::from_str(include_str!("../../shared/packs.json")).expect("invalid packs.json")
    })
}

/// A pack by template id (`pack:map`).
pub fn find(template_id: &str) -> Option<&'static Pack> {
    let id = template_id.strip_prefix(PREFIX)?;
    catalog().packs.iter().find(|p| p.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_parses() {
        let map = find("pack:map").unwrap();
        assert!(map.steps.len() >= 8);
        assert!(map.steps.iter().all(|s| !s.c.is_empty() && s.h > 0.0));
        assert!(find("pack:nope").is_none());
        assert!(find("map").is_none());
    }
}
