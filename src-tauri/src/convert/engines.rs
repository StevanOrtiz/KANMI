//! Runs each conversion, with the external programs when needed.
use super::documents;
use super::formats::Engine;
use crate::error::{AppError, AppResult};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

pub type Progress = Arc<dyn Fn(f32) + Send + Sync>;

fn env_dir(name: &str) -> PathBuf {
    PathBuf::from(std::env::var_os(name).unwrap_or_default())
}

fn on_path(exe: &str) -> Option<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|dir| dir.join(exe))
        .find(|p| p.is_file())
}

fn winget_ffmpeg() -> Option<PathBuf> {
    let children = |dir: PathBuf| {
        std::fs::read_dir(dir)
            .into_iter()
            .flatten()
            .filter_map(|e| Some(e.ok()?.path()))
    };
    children(env_dir("LOCALAPPDATA").join("Microsoft/WinGet/Packages"))
        .filter(|p| p.to_string_lossy().contains("FFmpeg"))
        .flat_map(children)
        .map(|build| build.join("bin/ffmpeg.exe"))
        .find(|p| p.is_file())
}

/// Location of the program an engine needs.
pub fn find(engine: Engine) -> Option<PathBuf> {
    let programs = [env_dir("ProgramFiles"), env_dir("ProgramFiles(x86)")];
    let first = |relative: &str| {
        programs
            .iter()
            .map(|p| p.join(relative))
            .find(|p| p.is_file())
    };
    match engine {
        Engine::Native => Some(PathBuf::new()),
        // The app's PATH may predate a winget install.
        Engine::Ffmpeg => on_path("ffmpeg.exe").or_else(winget_ffmpeg),
        Engine::Libreoffice => {
            on_path("soffice.exe").or_else(|| first("LibreOffice/program/soffice.exe"))
        }
        Engine::Blender => on_path("blender.exe").or_else(|| {
            let mut installed: Vec<PathBuf> = programs
                .iter()
                .flat_map(|p| {
                    std::fs::read_dir(p.join("Blender Foundation"))
                        .into_iter()
                        .flatten()
                        .filter_map(|e| Some(e.ok()?.path().join("blender.exe")))
                })
                .filter(|p| p.is_file())
                .collect();
            // Highest installed version first.
            installed.sort();
            installed
                .pop()
                .or_else(|| first("Steam/steamapps/common/Blender/blender.exe"))
        }),
    }
}

fn command(program: &Path) -> Command {
    let mut cmd = Command::new(program);
    cmd.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no console window
    }
    cmd
}

fn failed(detail: &str) -> AppError {
    let last = detail
        .lines()
        .rev()
        .find(|l| !l.trim().is_empty())
        .unwrap_or("error desconocido");
    AppError::Validation(format!("La conversión falló: {}", last.trim()))
}

fn seconds(clock: &str) -> Option<f64> {
    clock.trim().split(':').try_fold(0.0, |total, part| {
        Some(total * 60.0 + part.parse::<f64>().ok()?)
    })
}

fn ffmpeg_args(to: &str) -> &'static [&'static str] {
    match to {
        "jpg" => &["-frames:v", "1", "-q:v", "2", "-pix_fmt", "yuvj420p"],
        "png" => &["-frames:v", "1"],
        "avif" => &[
            "-frames:v",
            "1",
            "-c:v",
            "libaom-av1",
            "-still-picture",
            "1",
            "-crf",
            "24",
            "-cpu-used",
            "6",
        ],
        // Keeps every frame of an animated GIF.
        "webp" => &["-c:v", "libwebp", "-quality", "90", "-loop", "0"],
        "mp4" => &[
            "-movflags",
            "+faststart",
            "-pix_fmt",
            "yuv420p",
            "-vf",
            "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        ],
        "mp3" => &["-vn", "-c:a", "libmp3lame", "-q:a", "2"],
        "ogg" => &["-vn", "-c:a", "libvorbis", "-q:a", "5"],
        "aac" => &["-vn", "-c:a", "aac", "-b:a", "192k"],
        "wav" => &["-vn", "-c:a", "pcm_s16le"],
        "flac" => &["-vn", "-c:a", "flac"],
        _ => &[],
    }
}

fn ffmpeg(exe: &Path, input: &Path, to: &str, out: &Path, progress: Progress) -> AppResult<()> {
    let mut child = command(exe)
        .args([
            "-hide_banner",
            "-nostats",
            "-y",
            "-progress",
            "pipe:1",
            "-i",
        ])
        .arg(input)
        .args(ffmpeg_args(to))
        .arg(out)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let stdout = child.stdout.take().expect("piped");
    let stderr = child.stderr.take().expect("piped");

    // stderr carries the total duration and any error; stdout the position.
    let duration = Arc::new(Mutex::new(0.0f64));
    let total = duration.clone();
    let log = std::thread::spawn(move || {
        let mut kept = String::new();
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if let Some(rest) = line.trim().strip_prefix("Duration: ") {
                if let Some(s) = rest.split(',').next().and_then(seconds) {
                    *total.lock().unwrap() = s;
                }
            }
            kept.push_str(&line);
            kept.push('\n');
        }
        kept
    });
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        if let Some(position) = line.strip_prefix("out_time=").and_then(seconds) {
            let total = *duration.lock().unwrap();
            if total > 0.0 {
                progress((position / total).clamp(0.0, 0.99) as f32);
            }
        }
    }
    let status = child.wait()?;
    let log = log.join().unwrap_or_default();
    if !status.success() {
        return Err(failed(&log));
    }
    Ok(())
}

fn office(exe: &Path, input: &Path, to: &str, out: &Path) -> AppResult<()> {
    let dir = out.parent().expect("job folder");
    // A private profile works even while the user has LibreOffice open.
    let profile = std::env::temp_dir().join("commission-suite-office");
    let filter = match to {
        "txt" => "txt:Text (encoded):UTF8",
        other => other,
    };
    let result = command(exe)
        .arg(format!(
            "-env:UserInstallation=file:///{}",
            profile.to_string_lossy().replace('\\', "/")
        ))
        .args([
            "--headless",
            "--norestore",
            "--convert-to",
            filter,
            "--outdir",
        ])
        .arg(dir)
        .arg(input)
        .output()?;
    let produced = dir.join(format!(
        "{}.{to}",
        input.file_stem().unwrap_or_default().to_string_lossy()
    ));
    if !produced.is_file() {
        return Err(failed(&String::from_utf8_lossy(&result.stderr)));
    }
    if produced != out {
        std::fs::rename(produced, out)?;
    }
    Ok(())
}

const BLENDER_SCRIPT: &str = r#"
import bpy, sys
src, dst, to = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.lower().endswith(".fbx"):
    bpy.ops.import_scene.fbx(filepath=src)
else:
    bpy.ops.wm.obj_import(filepath=src)
if not bpy.context.scene.objects:
    raise SystemExit("El archivo no tiene objetos")
if to == "glb":
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
elif to == "gltf":
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLTF_SEPARATE")
elif to == "obj":
    bpy.ops.wm.obj_export(filepath=dst)
elif to == "stl":
    bpy.ops.wm.stl_export(filepath=dst)
else:
    bpy.ops.export_scene.fbx(filepath=dst)
"#;

fn blender(exe: &Path, input: &Path, to: &str, out: &Path) -> AppResult<()> {
    let result = command(exe)
        .args([
            "--background",
            "--factory-startup",
            "--python-exit-code",
            "1",
            "--python-expr",
        ])
        .arg(BLENDER_SCRIPT)
        .arg("--")
        .arg(input)
        .arg(out)
        .arg(to)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()?;
    if !result.status.success() || !out.is_file() {
        let mut log = String::from_utf8_lossy(&result.stdout).into_owned();
        log.push_str(&String::from_utf8_lossy(&result.stderr));
        return Err(failed(&log));
    }
    Ok(())
}

fn svg_to_png(input: &Path, out: &Path) -> AppResult<()> {
    use resvg::{tiny_skia, usvg};
    let options = usvg::Options {
        resources_dir: input.parent().map(Path::to_path_buf),
        ..Default::default()
    };
    let fonts = usvg::FontdbResolver::system();
    let resolvers = usvg::Resolvers {
        font: &fonts,
        ..Default::default()
    };
    let mut data = Vec::new();
    std::fs::File::open(input)?.read_to_end(&mut data)?;
    let tree = usvg::Tree::from_data(&data, &options, &resolvers)
        .map_err(|e| AppError::Validation(format!("SVG inválido: {e}")))?;
    let size = tree.size().to_int_size();
    let mut pixmap = tiny_skia::Pixmap::new(size.width(), size.height())
        .ok_or_else(|| AppError::Validation("El SVG es demasiado grande.".into()))?;
    resvg::render(
        &tree,
        tiny_skia::Transform::identity(),
        &mut pixmap.as_mut(),
    );
    pixmap
        .save_png(out)
        .map_err(|e| AppError::Validation(e.to_string()))
}

fn require(engine: Engine) -> AppResult<PathBuf> {
    find(engine).ok_or_else(|| {
        let name = match engine {
            Engine::Ffmpeg => "FFmpeg",
            Engine::Libreoffice => "LibreOffice",
            _ => "Blender",
        };
        AppError::Validation(format!("Para esta conversión hay que instalar {name}."))
    })
}

/// Writes `out` (plus companion files next to it) from `input`.
pub fn run(
    engine: Engine,
    input: &Path,
    from: &str,
    to: &str,
    out: &Path,
    progress: Progress,
) -> AppResult<()> {
    match (from, to) {
        ("pdf", "png") => {
            documents::pdf_to_png(input, out, &|p| progress(p))?;
        }
        // Slides become a PDF first, so every slide gets its own image.
        ("pptx", "png") => {
            let pdf = out.with_extension("pdf");
            office(&require(Engine::Libreoffice)?, input, "pdf", &pdf)?;
            documents::pdf_to_png(&pdf, out, &|p| progress(p))?;
            std::fs::remove_file(pdf)?;
        }
        ("svg", "png") => svg_to_png(input, out)?,
        ("svg", _) => {
            let png = out.with_extension("tmp.png");
            svg_to_png(input, &png)?;
            let result = ffmpeg(&require(Engine::Ffmpeg)?, &png, to, out, progress);
            std::fs::remove_file(png)?;
            result?;
        }
        _ => match engine {
            Engine::Ffmpeg => ffmpeg(&require(engine)?, input, to, out, progress)?,
            Engine::Libreoffice => office(&require(engine)?, input, to, out)?,
            Engine::Blender => blender(&require(engine)?, input, to, out)?,
            Engine::Native => documents::convert(input, from, to, out)?,
        },
    }
    Ok(())
}
