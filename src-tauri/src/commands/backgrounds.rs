//! Wallpapers chosen by the user. They are copied to a folder at the root of
//! the system drive so they can also be managed from Explorer.
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::path::{Path, PathBuf};

const EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];
const MAX_BYTES: u64 = 40 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct Background {
    pub name: String,
    pub path: String,
}

pub fn backgrounds_dir() -> PathBuf {
    let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    Path::new(&format!("{drive}\\"))
        .join("KANMI")
        .join("Fondos")
}

/// Moves the folder used when the app was called "Commission Suite".
pub fn adopt_old_folder(dir: &Path) {
    let Some(root) = dir.parent().and_then(Path::parent) else {
        return;
    };
    let old = root.join("CommissionSuite").join("Fondos");
    if old.is_dir() && !dir.exists() {
        let moved = dir
            .parent()
            .map_or(Ok(()), std::fs::create_dir_all)
            .and_then(|()| std::fs::rename(&old, dir));
        if let Err(e) = moved {
            tracing::warn!("old wallpaper folder: {e}");
        }
    }
}

fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| EXTENSIONS.contains(&e.to_lowercase().as_str()))
}

fn list_in(dir: &Path) -> AppResult<Vec<Background>> {
    std::fs::create_dir_all(dir)?;
    let mut items: Vec<Background> = std::fs::read_dir(dir)?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.is_file() && is_image(path))
        .map(|path| Background {
            name: path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            path: path.to_string_lossy().into_owned(),
        })
        .collect();
    items.sort_by_key(|b| b.name.to_lowercase());
    Ok(items)
}

/// Copies `source` into `dir` without overwriting a different file of the same name.
fn add_to(dir: &Path, source: &Path) -> AppResult<Background> {
    if !is_image(source) {
        return Err(AppError::Validation("Elegí una imagen.".into()));
    }
    if std::fs::metadata(source)?.len() > MAX_BYTES {
        return Err(AppError::Validation("La imagen pesa más de 40 MB.".into()));
    }
    std::fs::create_dir_all(dir)?;
    let stem = source.file_stem().unwrap_or_default().to_string_lossy();
    let ext = source.extension().unwrap_or_default().to_string_lossy();
    let mut target = dir.join(format!("{stem}.{ext}"));
    let mut copy = 2;
    while target.exists() && target != source {
        target = dir.join(format!("{stem} ({copy}).{ext}"));
        copy += 1;
    }
    if target != source {
        std::fs::copy(source, &target)?;
    }
    Ok(Background {
        name: target
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        path: target.to_string_lossy().into_owned(),
    })
}

/// Only a plain file name inside `dir` can be deleted.
fn remove_from(dir: &Path, name: &str) -> AppResult<()> {
    let path = dir.join(name);
    if Path::new(name).file_name().and_then(|n| n.to_str()) != Some(name) || !is_image(&path) {
        return Err(AppError::Validation("Nombre de fondo inválido.".into()));
    }
    std::fs::remove_file(path)?;
    Ok(())
}

#[tauri::command]
pub fn list_backgrounds() -> AppResult<Vec<Background>> {
    list_in(&backgrounds_dir())
}

#[tauri::command]
pub fn add_background(source_path: String) -> AppResult<Background> {
    add_to(&backgrounds_dir(), Path::new(&source_path))
}

#[tauri::command]
pub fn delete_background(name: String) -> AppResult<()> {
    remove_from(&backgrounds_dir(), &name)
}

#[tauri::command]
pub fn open_backgrounds_folder() -> AppResult<()> {
    std::fs::create_dir_all(backgrounds_dir())?;
    std::process::Command::new("explorer")
        .arg(backgrounds_dir())
        .spawn()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::sandbox;

    #[test]
    fn copies_without_overwriting_and_only_deletes_inside_the_folder() {
        let root = sandbox();
        let dir = root.join("Fondos");
        let source = root.join("playa.png");
        std::fs::write(&source, b"x").unwrap();

        assert_eq!(add_to(&dir, &source).unwrap().name, "playa.png");
        assert_eq!(add_to(&dir, &source).unwrap().name, "playa (2).png");
        assert_eq!(list_in(&dir).unwrap().len(), 2);
        assert!(add_to(&dir, &root.join("a.exe")).is_err());
        assert!(remove_from(&dir, "..\\playa.png").is_err());
        remove_from(&dir, "playa.png").unwrap();
        assert_eq!(list_in(&dir).unwrap().len(), 1);
        assert!(source.exists());
    }
}
