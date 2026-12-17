//! Batch resizing for Roblox: icons, thumbnails and textures.
use crate::db::models::ImageResult;
use crate::error::{AppError, AppResult};
use image::imageops::FilterType;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Preset {
    /// 512×512, cropped from the center.
    Icon,
    /// 1920×1080, cropped from the center.
    Thumbnail,
    /// Shrunk to fit 1024×1024, never enlarged.
    Texture,
}

impl Preset {
    pub fn parse(name: &str) -> AppResult<Preset> {
        match name {
            "icon" => Ok(Preset::Icon),
            "thumbnail" => Ok(Preset::Thumbnail),
            "texture" => Ok(Preset::Texture),
            _ => Err(AppError::Validation("Medida desconocida.".into())),
        }
    }

    fn suffix(self) -> &'static str {
        match self {
            Preset::Icon => "icon",
            Preset::Thumbnail => "thumbnail",
            Preset::Texture => "texture",
        }
    }
}

/// A name that does not overwrite anything already in the folder.
fn free_name(dir: &Path, stem: &str, suffix: &str) -> PathBuf {
    let first = dir.join(format!("{stem}-{suffix}.png"));
    if !first.exists() {
        return first;
    }
    (2..)
        .map(|n| dir.join(format!("{stem}-{suffix}-{n}.png")))
        .find(|p| !p.exists())
        .expect("an unused name exists")
}

fn process(file: &Path, preset: Preset, out_dir: &Path) -> AppResult<(PathBuf, u32, u32)> {
    let picture = image::open(file)
        .map_err(|e| AppError::Validation(format!("No se pudo leer la imagen: {e}")))?;
    let resized = match preset {
        Preset::Icon => picture.resize_to_fill(512, 512, FilterType::Lanczos3),
        Preset::Thumbnail => picture.resize_to_fill(1920, 1080, FilterType::Lanczos3),
        Preset::Texture if picture.width() > 1024 || picture.height() > 1024 => {
            picture.resize(1024, 1024, FilterType::Lanczos3)
        }
        Preset::Texture => picture,
    };
    let stem = file
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("imagen");
    let target = free_name(out_dir, stem, preset.suffix());
    resized
        .save(&target)
        .map_err(|e| AppError::Validation(format!("No se pudo guardar la imagen: {e}")))?;
    Ok((target, resized.width(), resized.height()))
}

/// Resizes every file into `out_dir`; one failure does not stop the others.
pub fn prepare(files: &[String], preset: Preset, out_dir: &Path) -> AppResult<Vec<ImageResult>> {
    std::fs::create_dir_all(out_dir)?;
    Ok(files
        .iter()
        .map(|file| {
            let name = Path::new(file)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(file)
                .to_string();
            match process(Path::new(file), preset, out_dir) {
                Ok((output, width, height)) => ImageResult {
                    file: name,
                    output: Some(output.to_string_lossy().into_owned()),
                    width: i64::from(width),
                    height: i64::from(height),
                    error: None,
                },
                Err(e) => ImageResult {
                    file: name,
                    output: None,
                    width: 0,
                    height: 0,
                    error: Some(e.to_string()),
                },
            }
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sandbox() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cs-img-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn picture(dir: &Path, name: &str, w: u32, h: u32) -> String {
        let path = dir.join(name);
        image::RgbImage::from_pixel(w, h, image::Rgb([200, 40, 40]))
            .save(&path)
            .unwrap();
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn makes_icons_thumbnails_and_textures() {
        let dir = sandbox();
        let wide = picture(&dir, "ancha.png", 2000, 500);
        let small = picture(&dir, "chica.png", 256, 128);
        let out = dir.join("salida");

        let icon = prepare(std::slice::from_ref(&wide), Preset::Icon, &out).unwrap();
        assert_eq!((icon[0].width, icon[0].height), (512, 512));
        let thumb = prepare(std::slice::from_ref(&wide), Preset::Thumbnail, &out).unwrap();
        assert_eq!((thumb[0].width, thumb[0].height), (1920, 1080));
        let texture = prepare(&[wide, small], Preset::Texture, &out).unwrap();
        assert_eq!((texture[0].width, texture[0].height), (1024, 256));
        assert_eq!((texture[1].width, texture[1].height), (256, 128));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn never_overwrites_and_reports_bad_files_one_by_one() {
        let dir = sandbox();
        let good = picture(&dir, "a.png", 64, 64);
        let bad = dir.join("b.png");
        std::fs::write(&bad, "no es una imagen").unwrap();
        let out = dir.join("salida");

        prepare(std::slice::from_ref(&good), Preset::Icon, &out).unwrap();
        let again = prepare(
            &[good, bad.to_string_lossy().into_owned()],
            Preset::Icon,
            &out,
        )
        .unwrap();
        assert!(again[0]
            .output
            .as_deref()
            .unwrap()
            .ends_with("a-icon-2.png"));
        assert!(again[1].error.is_some());
        assert!(Preset::parse("raro").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }
}
