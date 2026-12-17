//! Batch rename of files, safe against collisions and chained names.
use crate::db::models::{RenameItem, RenameOutcome};
use std::path::{Path, PathBuf};

const FORBIDDEN: [char; 9] = ['\\', '/', ':', '*', '?', '"', '<', '>', '|'];

fn bad_name(name: &str) -> Option<&'static str> {
    if name.trim().is_empty() || name == "." || name == ".." {
        Some("El nombre está vacío.")
    } else if name
        .chars()
        .any(|c| FORBIDDEN.contains(&c) || c.is_control())
    {
        Some("El nombre tiene caracteres que Windows no permite.")
    } else if name.ends_with('.') || name.ends_with(' ') {
        Some("El nombre no puede terminar en punto ni espacio.")
    } else {
        None
    }
}

fn outcome(item: &RenameItem, error: Option<String>) -> RenameOutcome {
    RenameOutcome {
        from: item.from.clone(),
        to: item.to.clone(),
        error,
    }
}

/// Renames every file, all or nothing per file. Files are first moved to
/// temporary names so `a → b` together with `b → c` works.
pub fn rename_all(items: &[RenameItem]) -> Vec<RenameOutcome> {
    let mut results: Vec<Option<RenameOutcome>> = vec![None; items.len()];
    let lower = |p: &Path| p.to_string_lossy().to_lowercase();

    // Which files can move at all; only those free up their old name.
    let basic: Vec<Option<&'static str>> = items
        .iter()
        .map(|item| {
            bad_name(&item.to).or_else(|| {
                (!PathBuf::from(&item.from).is_file()).then_some("El archivo ya no existe.")
            })
        })
        .collect();
    let moving: Vec<String> = items
        .iter()
        .zip(&basic)
        .filter(|(_, error)| error.is_none())
        .map(|(item, _)| lower(Path::new(&item.from)))
        .collect();

    let mut targets: Vec<(usize, PathBuf, PathBuf)> = Vec::new();
    let mut taken: Vec<String> = Vec::new();
    for (i, item) in items.iter().enumerate() {
        if let Some(reason) = basic[i] {
            results[i] = Some(outcome(item, Some(reason.to_string())));
            continue;
        }
        let from = PathBuf::from(&item.from);
        let target = from.parent().unwrap_or(Path::new("")).join(&item.to);
        let key = lower(&target);
        let error = if taken.contains(&key) {
            Some("Otro archivo del lote ya tomó ese nombre.")
        } else if target.exists() && key != lower(&from) && !moving.contains(&key) {
            Some("Ya existe un archivo con ese nombre.")
        } else {
            None
        };
        match error {
            Some(reason) => results[i] = Some(outcome(item, Some(reason.to_string()))),
            None => {
                taken.push(key.clone());
                if key != lower(&from) || target != from {
                    targets.push((i, from, target));
                }
            }
        }
    }

    // Phase 1: out of the way.
    let mut parked: Vec<(usize, PathBuf, PathBuf, PathBuf)> = Vec::new();
    for (i, from, target) in targets {
        let temp = from.with_file_name(format!(".kanmi-{}.tmp", uuid::Uuid::new_v4()));
        match std::fs::rename(&from, &temp) {
            Ok(()) => parked.push((i, from, target, temp)),
            Err(e) => results[i] = Some(outcome(&items[i], Some(e.to_string()))),
        }
    }
    // Phase 2: into place. Windows would overwrite silently, so check first;
    // a failure puts that file back where it was.
    for (i, from, target, temp) in parked {
        let error = if target.exists() {
            Some("Ya existe un archivo con ese nombre.".to_string())
        } else {
            std::fs::rename(&temp, &target).err().map(|e| e.to_string())
        };
        if error.is_some() {
            let _ = std::fs::rename(&temp, &from);
        }
        results[i] = Some(outcome(&items[i], error));
    }
    results
        .into_iter()
        .enumerate()
        .map(|(i, r)| r.unwrap_or_else(|| outcome(&items[i], None)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sandbox() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cs-ren-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn file(dir: &Path, name: &str) -> String {
        let path = dir.join(name);
        std::fs::write(&path, name).unwrap();
        path.to_string_lossy().into_owned()
    }

    fn item(from: &str, to: &str) -> RenameItem {
        RenameItem {
            from: from.into(),
            to: to.into(),
        }
    }

    #[test]
    fn renames_files_and_handles_a_chain() {
        let dir = sandbox();
        let a = file(&dir, "a.png");
        let b = file(&dir, "b.png");
        let results = rename_all(&[item(&a, "b.png"), item(&b, "c.png")]);
        assert!(results.iter().all(|r| r.error.is_none()), "{results:?}");
        assert_eq!(std::fs::read_to_string(dir.join("b.png")).unwrap(), "a.png");
        assert_eq!(std::fs::read_to_string(dir.join("c.png")).unwrap(), "b.png");
        assert!(!dir.join("a.png").exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn refuses_collisions_bad_names_and_missing_files() {
        let dir = sandbox();
        let a = file(&dir, "a.png");
        let b = file(&dir, "b.png");
        let keep = file(&dir, "keep.png");
        let results = rename_all(&[
            item(&a, "keep.png"),
            item(&b, "x/y.png"),
            item(&keep, "con?.png"),
            item(&dir.join("nada.png").to_string_lossy(), "z.png"),
        ]);
        assert!(results.iter().all(|r| r.error.is_some()), "{results:?}");
        assert!(dir.join("a.png").exists() && dir.join("b.png").exists());

        let twin_a = file(&dir, "t1.png");
        let twin_b = file(&dir, "t2.png");
        let twins = rename_all(&[item(&twin_a, "igual.png"), item(&twin_b, "IGUAL.png")]);
        assert!(twins[0].error.is_none());
        assert!(twins[1].error.is_some());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn only_changing_the_case_works() {
        let dir = sandbox();
        let a = file(&dir, "hoja.png");
        let results = rename_all(&[item(&a, "Hoja.png")]);
        assert!(results[0].error.is_none());
        let _ = std::fs::remove_dir_all(dir);
    }
}
