//! Reads 3D models with headless Blender and reports what usually goes wrong
//! when they are imported into Roblox, and can write a cleaned-up FBX.
use super::engines::{command, find};
use super::formats::Engine;
use crate::db::models::{Finding, FolderEntry, ModelReport};
use crate::error::{AppError, AppResult};
use serde::Deserialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};

/// Guideline for one mesh; heavier models import slowly and run worse on phones.
pub const TRIANGLE_LIMIT: i64 = 20_000;
/// Roblox shrinks bigger textures to this size.
pub const TEXTURE_LIMIT: i64 = 1024;
/// Most models checked in one folder run.
const MAX_FILES: usize = 40;
const MARKER: &str = "KANMI_REPORT ";
const MODELS: [&str; 4] = ["fbx", "obj", "glb", "gltf"];

const INSPECT_SCRIPT: &str = r#"
import bpy, sys, json, mathutils
files = sys.argv[sys.argv.index("--") + 1:]

def load(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    low = src.lower()
    if low.endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=src)
    elif low.endswith((".glb", ".gltf")):
        bpy.ops.import_scene.gltf(filepath=src)
    else:
        bpy.ops.wm.obj_import(filepath=src)

def analyze(src):
    load(src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    tris = 0
    ngons = 0
    no_uv = []
    scaled = []
    materials = set()
    lo = [1e18, 1e18, 1e18]
    hi = [-1e18, -1e18, -1e18]
    for o in meshes:
        for p in o.data.polygons:
            n = len(p.vertices)
            tris += max(n - 2, 0)
            if n > 4:
                ngons += 1
        if not o.data.uv_layers:
            no_uv.append(o.name)
        if any(abs(s - 1.0) > 1e-4 for s in o.scale):
            scaled.append(o.name)
        for slot in o.material_slots:
            if slot.material:
                materials.add(slot.material.name)
        for corner in o.bound_box:
            w = o.matrix_world @ mathutils.Vector(corner)
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    images = [list(i.size) for i in bpy.data.images if i.size[0] and i.type == "IMAGE"]
    size = [hi[i] - lo[i] for i in range(3)] if meshes else [0, 0, 0]
    return {
        "meshes": len(meshes), "triangles": tris, "ngons": ngons,
        "no_uv": no_uv, "scaled": scaled, "materials": len(materials),
        "images": images, "size": size,
    }

for src in files:
    try:
        out = analyze(src)
        out["file"] = src
    except BaseException as e:
        out = {"file": src, "error": str(e)[-200:]}
    print("KANMI_REPORT " + json.dumps(out))
"#;

const EXPORT_SCRIPT: &str = r#"
import bpy, sys
src, dst = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
low = src.lower()
if low.endswith(".fbx"):
    bpy.ops.import_scene.fbx(filepath=src)
elif low.endswith((".glb", ".gltf")):
    bpy.ops.import_scene.gltf(filepath=src)
else:
    bpy.ops.wm.obj_import(filepath=src)
scene = bpy.context.scene
# Cameras, lights and empties only add noise in Roblox.
for o in list(scene.objects):
    if o.type not in ("MESH", "ARMATURE"):
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in scene.objects if o.type == "MESH"]
if not meshes:
    raise SystemExit("El archivo no tiene mallas")
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
try:
    bpy.ops.object.make_single_user(object=True, obdata=True)
except RuntimeError:
    pass
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
for o in meshes:
    bpy.context.view_layer.objects.active = o
    mod = o.modifiers.new("KanmiTriangulate", "TRIANGULATE")
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    except RuntimeError:
        o.modifiers.remove(mod)
bpy.ops.export_scene.fbx(
    filepath=dst,
    object_types={"MESH", "ARMATURE"},
    add_leaf_bones=False,
    use_mesh_modifiers=True,
    apply_scale_options="FBX_SCALE_ALL",
    path_mode="COPY",
    embed_textures=True,
    bake_anim=False,
)
"#;

#[derive(Debug, Clone, Deserialize)]
pub struct Raw {
    pub meshes: i64,
    pub triangles: i64,
    pub ngons: i64,
    pub no_uv: Vec<String>,
    pub scaled: Vec<String>,
    pub materials: i64,
    pub images: Vec<[i64; 2]>,
    pub size: [f64; 3],
}

#[derive(Debug, Deserialize)]
struct Line {
    file: String,
    error: Option<String>,
    #[serde(flatten)]
    raw: Option<Raw>,
}

fn finding(path: &str, rule: &str, severity: &str) -> Finding {
    Finding {
        path: path.to_string(),
        line: None,
        rule: rule.to_string(),
        severity: severity.to_string(),
    }
}

/// Turns what Blender saw into findings. Messages live in the frontend.
pub fn report(name: &str, raw: Raw) -> ModelReport {
    let mut findings = Vec::new();
    if raw.meshes == 0 {
        findings.push(finding(name, "model-empty", "error"));
    }
    if raw.triangles > TRIANGLE_LIMIT {
        findings.push(finding(name, "model-triangles", "warning"));
    }
    for object in &raw.no_uv {
        findings.push(finding(object, "model-no-uv", "warning"));
    }
    if raw.materials > 1 {
        findings.push(finding(name, "model-materials", "warning"));
    }
    let largest = raw.images.iter().flatten().copied().max().unwrap_or(0);
    if largest > TEXTURE_LIMIT {
        findings.push(finding(name, "model-big-texture", "warning"));
    }
    let longest = raw.size.iter().copied().fold(0.0, f64::max);
    if raw.meshes > 0 && !(0.01..=1000.0).contains(&longest) {
        findings.push(finding(name, "model-size", "warning"));
    }
    for object in &raw.scaled {
        findings.push(finding(object, "model-scale", "info"));
    }
    if raw.ngons > 0 {
        findings.push(finding(name, "model-ngons", "info"));
    }
    ModelReport {
        name: name.to_string(),
        triangles: raw.triangles,
        meshes: raw.meshes,
        materials: raw.materials,
        textures: raw.images.len() as i64,
        largest_texture: largest,
        width: raw.size[0],
        height: raw.size[2],
        depth: raw.size[1],
        findings,
    }
}

/// Report lines in Blender's output, which also prints its own logs.
fn parse(output: &str) -> Vec<Line> {
    output
        .lines()
        .filter_map(|line| line.strip_prefix(MARKER))
        .filter_map(|json| serde_json::from_str(json).ok())
        .collect()
}

fn stem(path: &str) -> String {
    Path::new(path)
        .file_stem()
        .and_then(|n| n.to_str())
        .unwrap_or("modelo")
        .to_string()
}

fn is_model(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| MODELS.contains(&e.to_lowercase().as_str()))
}

struct Run {
    stdout: String,
    stderr: String,
    finished: bool,
}

/// Runs headless Blender with a script, reading both pipes while it works so a
/// chatty Blender cannot block on a full pipe.
fn run_blender(script: &str, args: &[&Path], timeout: Duration) -> AppResult<Run> {
    let exe = find(Engine::Blender).ok_or_else(|| {
        AppError::Validation("Revisar modelos necesita Blender instalado.".into())
    })?;
    let mut child = command(&exe)
        .args([
            "--background",
            "--factory-startup",
            "--python-exit-code",
            "1",
            "--python-expr",
        ])
        .arg(script)
        .arg("--")
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let mut stdout = child.stdout.take();
    let mut stderr = child.stderr.take();
    let read = |pipe: Option<&mut dyn Read>| {
        let mut text = String::new();
        if let Some(pipe) = pipe {
            let _ = pipe.read_to_string(&mut text);
        }
        text
    };
    let out = std::thread::spawn(move || read(stdout.as_mut().map(|p| p as &mut dyn Read)));
    let err = std::thread::spawn(move || read(stderr.as_mut().map(|p| p as &mut dyn Read)));
    let started = Instant::now();
    let finished = loop {
        if child.try_wait()?.is_some() {
            break true;
        }
        if started.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            break false;
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    Ok(Run {
        stdout: out.join().unwrap_or_default(),
        stderr: err.join().unwrap_or_default(),
        finished,
    })
}

fn last_line(run: &Run) -> String {
    run.stderr
        .lines()
        .chain(run.stdout.lines())
        .rev()
        .find(|l| !l.trim().is_empty())
        .unwrap_or("error desconocido")
        .trim()
        .to_string()
}

fn check_model_file(path: &Path) -> AppResult<()> {
    if !is_model(path) {
        return Err(AppError::Validation(
            "Solo se revisan modelos .fbx, .obj, .glb y .gltf.".into(),
        ));
    }
    if !path.is_file() {
        return Err(AppError::NotFound("Ese archivo ya no existe.".into()));
    }
    Ok(())
}

fn inspect_many(paths: &[PathBuf]) -> AppResult<Vec<FolderEntry>> {
    let args: Vec<&Path> = paths.iter().map(PathBuf::as_path).collect();
    let timeout = Duration::from_secs(60 + 30 * paths.len() as u64);
    let run = run_blender(INSPECT_SCRIPT, &args, timeout)?;
    let lines = parse(&run.stdout);
    if lines.is_empty() {
        return Err(AppError::Validation(if run.finished {
            format!("No se pudo leer el modelo: {}", last_line(&run))
        } else {
            "Blender tardó demasiado revisando el modelo.".into()
        }));
    }
    Ok(paths
        .iter()
        .map(|path| {
            let key = path.to_string_lossy();
            let file = stem(&key);
            match lines.iter().find(|l| l.file == key) {
                Some(Line { raw: Some(raw), .. }) => FolderEntry {
                    file: file.clone(),
                    report: Some(report(&file, raw.clone())),
                    error: None,
                },
                Some(Line { error, .. }) => FolderEntry {
                    file,
                    report: None,
                    error: Some(error.clone().unwrap_or_default()),
                },
                None => FolderEntry {
                    file,
                    report: None,
                    error: Some("Blender no llegó a revisarlo.".into()),
                },
            }
        })
        .collect())
}

pub fn inspect(path: &Path) -> AppResult<ModelReport> {
    check_model_file(path)?;
    let entry = inspect_many(&[path.to_path_buf()])?.remove(0);
    match (entry.report, entry.error) {
        (Some(report), _) => Ok(report),
        (_, error) => Err(AppError::Validation(format!(
            "No se pudo leer el modelo: {}",
            error.unwrap_or_default()
        ))),
    }
}

/// Every model in a folder (and its subfolders, up to three levels).
pub fn inspect_folder(dir: &Path) -> AppResult<Vec<FolderEntry>> {
    let mut files: Vec<PathBuf> = walkdir::WalkDir::new(dir)
        .max_depth(3)
        .into_iter()
        .filter_map(Result::ok)
        .map(walkdir::DirEntry::into_path)
        .filter(|p| p.is_file() && is_model(p))
        .collect();
    files.sort();
    files.truncate(MAX_FILES);
    if files.is_empty() {
        return Err(AppError::Validation(
            "No hay modelos .fbx, .obj, .glb o .gltf en esa carpeta.".into(),
        ));
    }
    inspect_many(&files)
}

/// Writes a Roblox-friendly FBX: scale applied, triangulated, no leaf bones,
/// no cameras or lights. Returns the report of the file it wrote.
pub fn export_for_roblox(input: &Path, output: &Path) -> AppResult<ModelReport> {
    check_model_file(input)?;
    if output.extension().and_then(|e| e.to_str()) != Some("fbx") {
        return Err(AppError::Validation(
            "El archivo de salida debe ser .fbx.".into(),
        ));
    }
    let run = run_blender(EXPORT_SCRIPT, &[input, output], Duration::from_secs(180))?;
    if !run.finished {
        return Err(AppError::Validation(
            "Blender tardó demasiado exportando el modelo.".into(),
        ));
    }
    if !output.is_file() {
        return Err(AppError::Validation(format!(
            "No se pudo exportar el modelo: {}",
            last_line(&run)
        )));
    }
    inspect(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw() -> Raw {
        Raw {
            meshes: 1,
            triangles: 500,
            ngons: 0,
            no_uv: vec![],
            scaled: vec![],
            materials: 1,
            images: vec![[512, 512]],
            size: [2.0, 3.0, 4.0],
        }
    }

    fn rules(raw: Raw) -> Vec<String> {
        report("Espada", raw)
            .findings
            .into_iter()
            .map(|f| f.rule)
            .collect()
    }

    #[test]
    fn a_clean_model_has_no_findings() {
        assert!(rules(raw()).is_empty());
        let report = report("Espada", raw());
        assert_eq!((report.width, report.height, report.depth), (2.0, 4.0, 3.0));
        assert_eq!(report.textures, 1);
    }

    #[test]
    fn flags_what_breaks_in_roblox() {
        let heavy = Raw {
            triangles: TRIANGLE_LIMIT + 1,
            ngons: 3,
            no_uv: vec!["Hoja".into()],
            scaled: vec!["Hoja".into()],
            materials: 3,
            images: vec![[2048, 1024]],
            size: [5000.0, 1.0, 1.0],
            ..raw()
        };
        assert_eq!(
            rules(heavy),
            [
                "model-triangles",
                "model-no-uv",
                "model-materials",
                "model-big-texture",
                "model-size",
                "model-scale",
                "model-ngons"
            ]
        );
        assert_eq!(rules(Raw { meshes: 0, ..raw() }), ["model-empty"]);
    }

    #[test]
    fn reads_reports_and_errors_between_blender_logs() {
        let output = format!(
            "Blender 5.0\n{MARKER}{}\nlog\n{MARKER}{}\n",
            r#"{"file":"a.obj","meshes":1,"triangles":12,"ngons":0,"no_uv":[],"scaled":[],"materials":1,"images":[],"size":[1,1,1]}"#,
            r#"{"file":"b.fbx","error":"corrupto"}"#
        );
        let lines = parse(&output);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].raw.as_ref().unwrap().triangles, 12);
        assert_eq!(lines[1].error.as_deref(), Some("corrupto"));
        assert!(parse("Blender quit").is_empty());
    }

    #[test]
    fn rejects_other_files_before_starting_blender() {
        assert!(inspect(Path::new("nota.txt")).is_err());
        assert!(inspect(Path::new("no-existe.fbx")).is_err());
        assert!(export_for_roblox(Path::new("no-existe.obj"), Path::new("x.fbx")).is_err());
        assert!(inspect_folder(&std::env::temp_dir().join("kanmi-no-existe")).is_err());
    }

    /// Needs Blender installed. Run with `--ignored`.
    #[test]
    #[ignore]
    fn reads_and_exports_real_models() {
        let dir = std::env::temp_dir().join(format!("kanmi-model-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("cuadro.obj"),
            "v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nf 1/1 2/2 3/3 4/4\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("triangulo.obj"),
            "v 0 0 0\nv 2 0 0\nv 0 2 0\nf 1 2 3\n",
        )
        .unwrap();
        std::fs::write(dir.join("roto.obj"), "esto no es un modelo").unwrap();

        let entries = inspect_folder(&dir).expect("folder");
        for e in &entries {
            println!(
                "{} -> {:?} {:?}",
                e.file,
                e.report.as_ref().map(|r| r.triangles),
                e.error
            );
        }
        assert_eq!(entries.len(), 3);
        let tris = |name: &str| {
            entries
                .iter()
                .find(|e| e.file == name)
                .and_then(|e| e.report.as_ref())
                .map(|r| r.triangles)
        };
        assert_eq!(tris("cuadro"), Some(2));
        assert_eq!(tris("triangulo"), Some(1));

        let out = dir.join("cuadro-roblox.fbx");
        let exported = export_for_roblox(&dir.join("cuadro.obj"), &out).expect("export");
        println!("{exported:?}");
        assert_eq!(exported.triangles, 2);
        let _ = std::fs::remove_dir_all(dir);
    }
}
