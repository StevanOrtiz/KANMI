//! The conversion table: which format can become which, and with what engine.

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Ffmpeg,
    Libreoffice,
    Blender,
    /// Built into the app.
    Native,
}

/// Source extension and the formats it can become.
pub const TABLE: [(&str, &[&str]); 20] = [
    ("png", &["jpg", "webp", "avif"]),
    ("jpg", &["png", "webp", "avif"]),
    ("jpeg", &["png", "webp", "avif"]),
    ("webp", &["png", "jpg"]),
    ("svg", &["png", "jpg", "webp"]),
    ("gif", &["webp", "mp4"]),
    ("pdf", &["docx", "txt", "html", "png"]),
    ("docx", &["pdf", "txt", "html", "md"]),
    ("doc", &["docx", "pdf"]),
    ("xlsx", &["csv", "pdf", "json"]),
    ("csv", &["xlsx", "json"]),
    ("json", &["csv", "xlsx"]),
    ("pptx", &["pdf", "png"]),
    ("txt", &["pdf", "docx", "md"]),
    ("rtf", &["docx", "pdf", "txt"]),
    ("odt", &["docx", "pdf"]),
    ("mp3", &["wav", "ogg", "aac", "flac"]),
    ("m4a", &["mp3", "wav", "aac"]),
    ("fbx", &["glb", "gltf", "obj"]),
    ("obj", &["fbx", "glb", "stl"]),
];

pub fn targets(from: &str) -> &'static [&'static str] {
    TABLE
        .iter()
        .find(|(ext, _)| *ext == from)
        .map_or(&[], |(_, to)| to)
}

/// The main engine of a conversion; `None` when it is not offered.
pub fn engine(from: &str, to: &str) -> Option<Engine> {
    use Engine::*;
    if !targets(from).contains(&to) {
        return None;
    }
    Some(match (from, to) {
        ("png" | "jpg" | "jpeg" | "webp" | "gif" | "mp3" | "m4a", _) => Ffmpeg,
        ("svg", "png") => Native,
        ("svg", _) => Ffmpeg,
        ("fbx" | "obj", _) => Blender,
        ("csv" | "json" | "pdf", _) | ("xlsx", "csv" | "json") => Native,
        ("docx", "txt" | "html" | "md") | ("txt", "docx" | "md") => Native,
        _ => Libreoffice,
    })
}
