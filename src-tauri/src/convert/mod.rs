//! File converter: results are kept for a week in the app data folder until
//! the user saves a copy wherever they want.
pub mod documents;
pub mod engines;
pub mod formats;
pub mod images;
pub mod inspect;

use crate::db;
use crate::error::{AppError, AppResult};
use chrono::{DateTime, Duration, Utc};
use engines::Progress;
use formats::Engine;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};

const KEEP_DAYS: i64 = 7;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversion {
    pub id: String,
    pub source_name: String,
    pub name: String,
    pub from: String,
    pub to: String,
    pub size: u64,
    /// Total files produced (multi-page images, .mtl, .bin...).
    pub files: usize,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub saved: bool,
}

#[derive(Serialize)]
pub struct Target {
    pub ext: &'static str,
    pub engine: Engine,
    pub ready: bool,
}

#[derive(Clone, Serialize)]
struct Step {
    job: String,
    percent: u8,
}

fn history_dir() -> PathBuf {
    db::app_root_dir().join("conversions")
}

fn job_dir(id: &str) -> AppResult<PathBuf> {
    uuid::Uuid::parse_str(id).map_err(|_| AppError::Validation("Conversión inválida.".into()))?;
    Ok(history_dir().join(id))
}

fn load(dir: &Path) -> Option<Conversion> {
    serde_json::from_slice(&std::fs::read(dir.join("meta.json")).ok()?).ok()
}

fn store(item: &Conversion) -> AppResult<()> {
    let json = serde_json::to_vec_pretty(item).map_err(std::io::Error::from)?;
    std::fs::write(job_dir(&item.id)?.join("meta.json"), json)?;
    Ok(())
}

/// Lists the history, deleting what is older than a week or half finished.
fn history_at(now: DateTime<Utc>) -> AppResult<Vec<Conversion>> {
    let root = history_dir();
    std::fs::create_dir_all(&root)?;
    let mut items = Vec::new();
    for entry in std::fs::read_dir(root)? {
        let dir = entry?.path();
        match load(&dir) {
            Some(item) if item.expires_at > now => items.push(item),
            // Without metadata it may still be converting: leave it a day.
            None if std::fs::metadata(&dir)?
                .modified()?
                .elapsed()
                .is_ok_and(|age| age.as_secs() < 86_400) => {}
            _ => std::fs::remove_dir_all(dir)?,
        }
    }
    items.sort_by_key(|item| std::cmp::Reverse(item.created_at));
    Ok(items)
}

fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_lowercase()
}

fn convert(input: &Path, to: &str, progress: Progress) -> AppResult<Conversion> {
    let from = extension(input);
    let engine = formats::engine(&from, to)
        .ok_or_else(|| AppError::Validation(format!("No se puede convertir {from} a {to}.")))?;
    if !input.is_file() {
        return Err(AppError::NotFound("No se encontró el archivo.".into()));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let dir = job_dir(&id)?;
    std::fs::create_dir_all(&dir)?;
    let stem = input.file_stem().unwrap_or_default().to_string_lossy();
    let out = dir.join(format!("{stem}.{to}"));

    let result = engines::run(engine, input, &from, to, &out, progress);
    let sizes: Vec<u64> = std::fs::read_dir(&dir)?
        .filter_map(|e| e.ok()?.metadata().ok().filter(|m| m.is_file()))
        .map(|m| m.len())
        .collect();
    let result = result.and_then(|()| match sizes.iter().sum::<u64>() {
        0 => Err(AppError::Validation(
            "La conversión no produjo nada.".into(),
        )),
        total => Ok(total),
    });
    let size = match result {
        Ok(size) => size,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&dir);
            return Err(e);
        }
    };
    // Multi-page results are named "name-1.png", "name-2.png"...
    let name = if out.is_file() {
        format!("{stem}.{to}")
    } else {
        format!("{stem}-1.{to}")
    };
    let now = Utc::now();
    let item = Conversion {
        id,
        source_name: input
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        name,
        from,
        to: to.to_string(),
        size,
        files: sizes.len(),
        created_at: now,
        expires_at: now + Duration::days(KEEP_DAYS),
        saved: false,
    };
    store(&item)?;
    Ok(item)
}

/// Copies the result to `target`; companions go beside it without overwriting.
fn save_to(id: &str, target: &Path) -> AppResult<()> {
    let dir = job_dir(id)?;
    let mut item =
        load(&dir).ok_or_else(|| AppError::NotFound("Ya no está en el historial.".into()))?;
    let folder = target
        .parent()
        .ok_or_else(|| AppError::Validation("Destino inválido.".into()))?;
    let companions: Vec<PathBuf> = std::fs::read_dir(&dir)?
        .filter_map(|e| Some(e.ok()?.path()))
        .filter(|p| {
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default();
            p.is_file() && name != "meta.json" && name != item.name
        })
        .collect();
    let beside = |file: &PathBuf| folder.join(file.file_name().unwrap_or_default());
    if let Some(taken) = companions.iter().map(beside).find(|p| p.exists()) {
        return Err(AppError::Conflict(format!(
            "Ya existe {} en esa carpeta. Elegí otra.",
            taken.file_name().unwrap_or_default().to_string_lossy()
        )));
    }
    // The save dialog already asked before replacing the main file.
    std::fs::copy(dir.join(&item.name), target)?;
    for file in &companions {
        std::fs::copy(file, beside(file))?;
    }
    item.saved = true;
    store(&item)
}

#[tauri::command]
pub fn converter_targets(extension: String) -> Vec<Target> {
    let from = extension.to_lowercase();
    formats::targets(&from)
        .iter()
        .filter_map(|&ext| {
            let mut engine = formats::engine(&from, ext)?;
            if from == "pptx" && ext == "png" {
                engine = Engine::Libreoffice;
            }
            let ready = engines::find(engine).is_some()
                // SVG is rasterized here but encoded by FFmpeg.
                && (!(from == "svg" && ext != "png") || engines::find(Engine::Ffmpeg).is_some());
            Some(Target { ext, engine, ready })
        })
        .collect()
}

#[tauri::command]
pub async fn convert_file(
    app: AppHandle,
    job: String,
    input_path: String,
    to: String,
) -> AppResult<Conversion> {
    let progress: Progress = Arc::new(move |fraction: f32| {
        let step = Step {
            job: job.clone(),
            percent: (fraction * 100.0) as u8,
        };
        let _ = app.emit("convert:progress", step);
    });
    tauri::async_runtime::spawn_blocking(move || convert(Path::new(&input_path), &to, progress))
        .await
        .map_err(|_| AppError::Validation("La conversión se interrumpió.".into()))?
}

/// Reads a model with headless Blender and lists what would go wrong in Roblox.
#[tauri::command]
pub async fn inspect_model(path: String) -> AppResult<crate::db::models::ModelReport> {
    tauri::async_runtime::spawn_blocking(move || inspect::inspect(Path::new(&path)))
        .await
        .map_err(|_| AppError::Validation("La revisión se interrumpió.".into()))?
}

/// Checks every model in a folder with one Blender run.
#[tauri::command]
pub async fn inspect_folder(dir: String) -> AppResult<Vec<crate::db::models::FolderEntry>> {
    tauri::async_runtime::spawn_blocking(move || inspect::inspect_folder(Path::new(&dir)))
        .await
        .map_err(|_| AppError::Validation("La revisión se interrumpió.".into()))?
}

/// Writes a cleaned FBX for Roblox and returns its report.
#[tauri::command]
pub async fn export_for_roblox(
    input: String,
    output: String,
) -> AppResult<crate::db::models::ModelReport> {
    tauri::async_runtime::spawn_blocking(move || {
        inspect::export_for_roblox(Path::new(&input), Path::new(&output))
    })
    .await
    .map_err(|_| AppError::Validation("La exportación se interrumpió.".into()))?
}

/// Resizes images into a folder: icon, thumbnail or texture.
#[tauri::command]
pub async fn prepare_images(
    files: Vec<String>,
    preset: String,
    out_dir: String,
) -> AppResult<Vec<crate::db::models::ImageResult>> {
    let preset = images::Preset::parse(&preset)?;
    tauri::async_runtime::spawn_blocking(move || {
        images::prepare(&files, preset, Path::new(&out_dir))
    })
    .await
    .map_err(|_| AppError::Validation("El proceso se interrumpió.".into()))?
}

/// Renames files in a batch.
#[tauri::command]
pub fn rename_files(
    items: Vec<crate::db::models::RenameItem>,
) -> Vec<crate::db::models::RenameOutcome> {
    crate::rename::rename_all(&items)
}

#[tauri::command]
pub fn list_conversions() -> AppResult<Vec<Conversion>> {
    history_at(Utc::now())
}

#[tauri::command]
pub fn save_conversion(id: String, target_path: String) -> AppResult<()> {
    save_to(&id, Path::new(&target_path))
}

#[tauri::command]
pub fn delete_conversion(id: String) -> AppResult<()> {
    std::fs::remove_dir_all(job_dir(&id)?)?;
    Ok(())
}

#[tauri::command]
pub fn clear_conversions() -> AppResult<()> {
    if history_dir().exists() {
        std::fs::remove_dir_all(history_dir())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::sandbox;

    fn quiet() -> Progress {
        Arc::new(|_| {})
    }

    #[test]
    fn history_saves_and_expires() {
        let root = sandbox();
        let source = root.join("datos.csv");
        std::fs::write(&source, "a,b\n1,2\n").unwrap();
        let item = convert(&source, "json", quiet()).unwrap();
        assert_eq!(item.name, "datos.json");
        save_to(&item.id, &root.join("copia.json")).unwrap();
        assert!(root.join("copia.json").is_file());
        assert!(history_at(Utc::now()).unwrap()[0].saved);
        assert!(history_at(Utc::now() + Duration::days(8))
            .unwrap()
            .is_empty());
        assert!(convert(&source, "mp3", quiet()).is_err());
        assert!(delete_conversion("..".into()).is_err());
    }

    /// A one-page PDF with a correct cross-reference table.
    fn sample_pdf(text: &str) -> String {
        let stream = format!("BT /F1 24 Tf 20 40 Td ({text}) Tj ET");
        let objects = [
            "<</Type/Catalog/Pages 2 0 R>>".to_string(),
            "<</Type/Pages/Kids[3 0 R]/Count 1>>".to_string(),
            "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>".to_string(),
            format!("<</Length {}>>stream\n{stream}\nendstream", stream.len()),
            "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>".to_string(),
        ];
        let mut pdf = "%PDF-1.4\n".to_string();
        let mut offsets = String::new();
        for (i, body) in objects.iter().enumerate() {
            offsets.push_str(&format!("{:010} 00000 n \n", pdf.len()));
            pdf.push_str(&format!("{} 0 obj{body}endobj\n", i + 1));
        }
        let start = pdf.len();
        format!("{pdf}xref\n0 6\n0000000000 65535 f \n{offsets}trailer<</Size 6/Root 1 0 R>>\nstartxref\n{start}\n%%EOF\n")
    }

    /// Needs LibreOffice: `cargo test office_engine -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn office_engine() {
        let root = sandbox();
        let txt = root.join("a.txt");
        std::fs::write(&txt, "Hola mundo\nSegunda línea").unwrap();
        let csv = root.join("a.csv");
        std::fs::write(&csv, "a,b\n1,2\n").unwrap();
        let mut failures = Vec::new();
        let mut run = |input: &Path, to: &str| -> Option<PathBuf> {
            let from = extension(input);
            match convert(input, to, quiet()) {
                Ok(item) => {
                    println!("ok {from}->{to} {} B, {} files", item.size, item.files);
                    Some(job_dir(&item.id).unwrap().join(item.name))
                }
                Err(e) => {
                    failures.push(format!("{from}->{to}: {e}"));
                    None
                }
            }
        };
        run(&txt, "pdf");
        let docx = run(&txt, "docx").unwrap();
        run(&docx, "pdf");
        let xlsx = run(&csv, "xlsx").unwrap();
        run(&xlsx, "pdf");
        // Seed the legacy formats with LibreOffice itself.
        let office = engines::find(Engine::Libreoffice).expect("libreoffice");
        for ext in ["doc", "rtf", "odt"] {
            std::process::Command::new(&office)
                .args(["--headless", "--convert-to", ext, "--outdir"])
                .arg(&root)
                .arg(&docx)
                .output()
                .unwrap();
            let input = root.join(docx.file_stem().unwrap()).with_extension(ext);
            for to in formats::targets(ext) {
                run(&input, to);
            }
        }
        // A two-slide presentation, written by Impress from a flat ODF file.
        let page = r#"<draw:page draw:name="p" draw:master-page-name="Default"/>"#;
        let fodp = root.join("deck.fodp");
        std::fs::write(&fodp, format!(r#"<?xml version="1.0" encoding="UTF-8"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.presentation"><office:body><office:presentation>{page}{page}</office:presentation></office:body></office:document>"#)).unwrap();
        std::process::Command::new(&office)
            .args(["--headless", "--convert-to", "pptx", "--outdir"])
            .arg(&root)
            .arg(&fodp)
            .output()
            .unwrap();
        let pptx = root.join("deck.pptx");
        run(&pptx, "pdf");
        run(&pptx, "png");
        assert!(failures.is_empty(), "{failures:#?}");
    }

    /// Needs FFmpeg and Blender: `cargo test real_engines -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_engines() {
        let root = sandbox();
        let exe = engines::find(Engine::Ffmpeg).expect("ffmpeg");
        let make = |args: &[&str], name: &str| {
            let ok = std::process::Command::new(&exe)
                .args(["-loglevel", "error", "-f", "lavfi", "-i"])
                .args(args)
                .arg(root.join(name))
                .status()
                .unwrap()
                .success();
            assert!(ok, "{name}");
        };
        for name in ["a.png", "a.jpg", "a.webp"] {
            make(&["testsrc=size=64x48", "-frames:v", "1"], name);
        }
        make(&["testsrc=size=64x48:rate=5:duration=1"], "a.gif");
        make(&["sine=duration=2"], "a.mp3");
        make(&["sine=duration=2"], "a.m4a");
        std::fs::write(
            root.join("a.svg"),
            r#"<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="32" height="48" fill="red"/></svg>"#,
        )
        .unwrap();
        std::fs::write(
            root.join("a.obj"),
            "o T\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n",
        )
        .unwrap();
        let mut failures = Vec::new();
        let mut fbx = root.join("a.fbx");
        for from in [
            "png", "jpg", "webp", "gif", "svg", "mp3", "m4a", "obj", "fbx",
        ] {
            let input = if from == "fbx" {
                fbx.clone()
            } else {
                root.join(format!("a.{from}"))
            };
            for to in formats::targets(from) {
                match convert(&input, to, quiet()) {
                    Ok(item) => {
                        println!("ok {from}->{to} {} B, {} files", item.size, item.files);
                        if *to == "fbx" {
                            fbx = job_dir(&item.id).unwrap().join(item.name);
                        }
                    }
                    Err(e) => failures.push(format!("{from}->{to}: {e}")),
                }
            }
        }
        // PDF pages through the Windows renderer.
        let pdf = root.join("a.pdf");
        std::fs::write(&pdf, sample_pdf("Hola mundo")).unwrap();
        for to in formats::targets("pdf") {
            match convert(&pdf, to, quiet()) {
                Ok(item) => println!("ok pdf->{to} {} B", item.size),
                Err(e) => failures.push(format!("pdf->{to}: {e}")),
            }
        }
        assert!(failures.is_empty(), "{failures:#?}");
    }
}
