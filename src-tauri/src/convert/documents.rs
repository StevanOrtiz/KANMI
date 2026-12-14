//! Conversions that need no external program: spreadsheets, text and PDF.
use crate::error::{AppError, AppResult};
use calamine::{open_workbook_auto, Data, Reader};
use serde_json::{Map, Value};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

type Rows = Vec<Vec<String>>;

fn invalid(e: impl std::fmt::Display) -> AppError {
    AppError::Validation(format!("No se pudo leer el archivo: {e}"))
}

fn read_text(path: &Path) -> AppResult<String> {
    let bytes = std::fs::read(path)?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.trim_start_matches('\u{feff}').to_string())
}

/* ---------- spreadsheets ---------- */

fn read_csv(path: &Path) -> AppResult<Rows> {
    let text = read_text(path)?;
    let first = text.lines().next().unwrap_or_default();
    // Excel in Spanish locales separates with semicolons.
    let delimiter = if first.matches(';').count() > first.matches(',').count() {
        b';'
    } else {
        b','
    };
    csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .delimiter(delimiter)
        .from_reader(text.as_bytes())
        .records()
        .map(|r| {
            r.map(|r| r.iter().map(str::to_string).collect())
                .map_err(invalid)
        })
        .collect()
}

/// First sheet of the workbook.
fn read_xlsx(path: &Path) -> AppResult<Rows> {
    let mut book = open_workbook_auto(path).map_err(invalid)?;
    let range = book
        .worksheet_range_at(0)
        .ok_or_else(|| invalid("no tiene hojas"))?
        .map_err(invalid)?;
    Ok(range
        .rows()
        .map(|row| {
            row.iter()
                .map(|cell| match cell {
                    Data::Empty => String::new(),
                    Data::DateTime(d) => d
                        .as_datetime()
                        .map_or_else(|| d.as_f64().to_string(), |d| d.to_string()),
                    other => other.to_string(),
                })
                .collect()
        })
        .collect())
}

fn text_of(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

/// An array of objects (or of arrays); the header is the union of all keys.
fn read_json(path: &Path) -> AppResult<Rows> {
    let value: Value = serde_json::from_str(&read_text(path)?).map_err(invalid)?;
    let items = match value {
        Value::Array(items) => items,
        object => vec![object],
    };
    if items.iter().all(Value::is_array) {
        return Ok(items
            .iter()
            .map(|r| r.as_array().into_iter().flatten().map(text_of).collect())
            .collect());
    }
    let mut header: Vec<String> = Vec::new();
    for item in &items {
        let object = item
            .as_object()
            .ok_or_else(|| invalid("se esperaba una lista de objetos"))?;
        for key in object.keys() {
            if !header.contains(key) {
                header.push(key.clone());
            }
        }
    }
    let mut rows = vec![header.clone()];
    for item in &items {
        rows.push(
            header
                .iter()
                .map(|k| item.get(k).map(text_of).unwrap_or_default())
                .collect(),
        );
    }
    Ok(rows)
}

/// Numbers stay numbers, except codes such as "007".
fn number(text: &str) -> Option<f64> {
    let digits = text.strip_prefix('-').unwrap_or(text);
    if digits.len() > 1 && digits.starts_with('0') && !digits.starts_with("0.") {
        return None;
    }
    if digits.len() > 15 || !digits.starts_with(|c: char| c.is_ascii_digit()) {
        return None;
    }
    text.parse().ok().filter(|n: &f64| n.is_finite())
}

fn write_table(rows: &Rows, to: &str, out: &Path) -> AppResult<()> {
    match to {
        "csv" => {
            let mut file = std::fs::File::create(out)?;
            // BOM so Excel reads accents correctly.
            file.write_all("\u{feff}".as_bytes())?;
            let mut writer = csv::WriterBuilder::new().flexible(true).from_writer(file);
            for row in rows {
                writer.write_record(row).map_err(invalid)?;
            }
            writer.flush()?;
        }
        "xlsx" => {
            let mut book = rust_xlsxwriter::Workbook::new();
            let sheet = book.add_worksheet();
            for (r, row) in rows.iter().enumerate() {
                for (c, cell) in row.iter().enumerate() {
                    match number(cell) {
                        Some(n) => sheet.write_number(r as u32, c as u16, n),
                        None => sheet.write_string(r as u32, c as u16, cell),
                    }
                    .map_err(invalid)?;
                }
            }
            book.save(out).map_err(invalid)?;
        }
        _ => {
            let header = rows.first().cloned().unwrap_or_default();
            let items: Vec<Value> = rows
                .iter()
                .skip(1)
                .map(|row| {
                    let mut object = Map::new();
                    for (i, key) in header.iter().enumerate() {
                        let cell = row.get(i).map(String::as_str).unwrap_or_default();
                        let value = number(cell)
                            .and_then(|_| serde_json::from_str(cell).ok())
                            .unwrap_or_else(|| Value::String(cell.to_string()));
                        object.insert(key.clone(), value);
                    }
                    Value::Object(object)
                })
                .collect();
            std::fs::write(out, serde_json::to_string_pretty(&items).map_err(invalid)?)?;
        }
    }
    Ok(())
}

/* ---------- text documents ---------- */

/// A paragraph and its heading level (0 = body text).
type Paragraph = (u8, String);

fn read_docx(path: &Path) -> AppResult<Vec<Paragraph>> {
    let mut archive = zip::ZipArchive::new(std::fs::File::open(path)?).map_err(invalid)?;
    let mut xml = String::new();
    archive
        .by_name("word/document.xml")
        .map_err(invalid)?
        .read_to_string(&mut xml)?;
    Ok(parse_docx(&xml))
}

fn unescape(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn escape(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control() || *c == '\t' || *c == '\n')
        .collect::<String>()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn parse_docx(xml: &str) -> Vec<Paragraph> {
    let mut paragraphs = Vec::new();
    let (mut level, mut text, mut in_text) = (0u8, String::new(), false);
    for chunk in xml.split('<') {
        let Some((tag, after)) = chunk.split_once('>') else {
            continue;
        };
        if tag == "/w:p" {
            paragraphs.push((level, std::mem::take(&mut text)));
            level = 0;
        } else if tag == "/w:t" {
            in_text = false;
        }
        match tag.split([' ', '/']).next().unwrap_or_default() {
            "w:t" if !tag.ends_with('/') => in_text = true,
            "w:tab" => text.push('\t'),
            "w:br" => text.push('\n'),
            "w:pStyle" => {
                let style = tag
                    .split("w:val=\"")
                    .nth(1)
                    .and_then(|v| v.split('"').next())
                    .unwrap_or_default()
                    .to_lowercase();
                if ["heading", "ttulo", "titulo", "título"]
                    .iter()
                    .any(|p| style.starts_with(p))
                {
                    level = style
                        .chars()
                        .find_map(|c| c.to_digit(10))
                        .unwrap_or(1)
                        .clamp(1, 6) as u8;
                }
            }
            _ => {}
        }
        if in_text {
            text.push_str(&unescape(after));
        }
    }
    paragraphs
}

fn plain(paragraphs: &[Paragraph]) -> String {
    paragraphs
        .iter()
        .map(|(_, t)| t.as_str())
        .collect::<Vec<_>>()
        .join("\r\n")
}

fn markdown(paragraphs: &[Paragraph]) -> String {
    paragraphs
        .iter()
        .filter(|(_, t)| !t.trim().is_empty())
        .map(|(level, t)| match level {
            0 => t.clone(),
            n => format!("{} {t}", "#".repeat(*n as usize)),
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn html(title: &str, paragraphs: &[Paragraph]) -> String {
    let body: String = paragraphs
        .iter()
        .filter(|(_, t)| !t.trim().is_empty())
        .map(|(level, t)| {
            let tag = if *level == 0 {
                "p".to_string()
            } else {
                format!("h{level}")
            };
            format!("<{tag}>{}</{tag}>\n", escape(t).replace('\n', "<br>"))
        })
        .collect();
    format!(
        "<!doctype html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n<title>{}</title>\n</head>\n<body>\n{body}</body>\n</html>\n",
        escape(title)
    )
}

const CONTENT_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#;
const RELS: &str = r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#;

fn write_docx(text: &str, out: &Path) -> AppResult<()> {
    let body: String = text
        .lines()
        .map(|line| {
            format!(
                "<w:p><w:r><w:t xml:space=\"preserve\">{}</w:t></w:r></w:p>",
                escape(line)
            )
        })
        .collect();
    let document = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>{body}</w:body></w:document>"
    );
    let mut zip = zip::ZipWriter::new(std::fs::File::create(out)?);
    for (name, content) in [
        ("[Content_Types].xml", CONTENT_TYPES),
        ("_rels/.rels", RELS),
        ("word/document.xml", document.as_str()),
    ] {
        zip.start_file(name, zip::write::SimpleFileOptions::default())
            .map_err(invalid)?;
        zip.write_all(content.as_bytes())?;
    }
    zip.finish().map_err(invalid)?;
    Ok(())
}

/* ---------- PDF ---------- */

fn pdf_text(path: &Path) -> AppResult<String> {
    // The parser panics on some malformed files.
    let text = std::panic::catch_unwind(|| pdf_extract::extract_text(path))
        .map_err(|_| invalid("PDF dañado o no compatible"))?
        .map_err(invalid)?;
    if text.trim().is_empty() {
        return Err(AppError::Validation(
            "El PDF no tiene texto (parece escaneado).".into(),
        ));
    }
    Ok(text.trim().to_string())
}

/// Renders every page with the PDF engine built into Windows.
#[cfg(windows)]
pub fn pdf_to_png(path: &Path, out: &Path, progress: &dyn Fn(f32)) -> AppResult<Vec<PathBuf>> {
    use windows::core::HSTRING;
    use windows::Data::Pdf::PdfDocument;
    use windows::Storage::StorageFile;
    use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};

    let full = std::path::absolute(path)?;
    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(full.as_os_str()))
        .and_then(|op| op.get())
        .map_err(invalid)?;
    let document = PdfDocument::LoadFromFileAsync(&file)
        .and_then(|op| op.get())
        .map_err(invalid)?;
    let pages = document.PageCount().map_err(invalid)?;
    let stem = out.file_stem().unwrap_or_default().to_string_lossy();
    let mut written = Vec::new();
    for index in 0..pages {
        let render = || -> windows::core::Result<Vec<u8>> {
            let stream = InMemoryRandomAccessStream::new()?;
            document
                .GetPage(index)?
                .RenderToStreamAsync(&stream)?
                .get()?;
            let size = stream.Size()? as u32;
            let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
            reader.LoadAsync(size)?.get()?;
            let mut bytes = vec![0; size as usize];
            reader.ReadBytes(&mut bytes)?;
            Ok(bytes)
        };
        let target = if pages == 1 {
            out.to_path_buf()
        } else {
            out.with_file_name(format!("{stem}-{}.png", index + 1))
        };
        std::fs::write(&target, render().map_err(invalid)?)?;
        written.push(target);
        progress((index + 1) as f32 / pages as f32);
    }
    Ok(written)
}

#[cfg(not(windows))]
pub fn pdf_to_png(_: &Path, _: &Path, _: &dyn Fn(f32)) -> AppResult<Vec<PathBuf>> {
    Err(AppError::Validation("Solo disponible en Windows.".into()))
}

/// Every conversion marked as `Native` except PDF to PNG and SVG.
pub fn convert(input: &Path, from: &str, to: &str, out: &Path) -> AppResult<()> {
    let title = input.file_stem().unwrap_or_default().to_string_lossy();
    match (from, to) {
        ("csv", _) => write_table(&read_csv(input)?, to, out),
        ("json", _) => write_table(&read_json(input)?, to, out),
        ("xlsx", _) => write_table(&read_xlsx(input)?, to, out),
        ("txt", "md") => Ok(std::fs::write(out, read_text(input)?)?),
        ("txt", "docx") => write_docx(&read_text(input)?, out),
        ("docx", _) => {
            let paragraphs = read_docx(input)?;
            let result = match to {
                "html" => html(&title, &paragraphs),
                "md" => markdown(&paragraphs),
                _ => plain(&paragraphs),
            };
            Ok(std::fs::write(out, result)?)
        }
        ("pdf", _) => {
            let text = pdf_text(input)?;
            match to {
                "docx" => write_docx(&text, out),
                "html" => {
                    let paragraphs: Vec<Paragraph> = text
                        .split("\n\n")
                        .map(|p| (0, p.trim().to_string()))
                        .collect();
                    Ok(std::fs::write(out, html(&title, &paragraphs))?)
                }
                _ => Ok(std::fs::write(out, text)?),
            }
        }
        _ => Err(AppError::Validation("Conversión no disponible.".into())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::testing::sandbox;

    #[test]
    fn spreadsheets_round_trip() {
        let dir = sandbox();
        let csv = dir.join("a.csv");
        std::fs::write(&csv, "nombre;precio;codigo\nIsla;250;007\n").unwrap();
        convert(&csv, "csv", "xlsx", &dir.join("a.xlsx")).unwrap();
        convert(&dir.join("a.xlsx"), "xlsx", "json", &dir.join("a.json")).unwrap();
        let json: Value = serde_json::from_str(&read_text(&dir.join("a.json")).unwrap()).unwrap();
        assert_eq!(json[0]["precio"], 250);
        assert_eq!(json[0]["codigo"], "007");
        convert(&dir.join("a.json"), "json", "csv", &dir.join("b.csv")).unwrap();
        assert!(read_csv(&dir.join("b.csv")).unwrap()[1].contains(&"007".to_string()));
    }

    #[test]
    fn text_documents() {
        let dir = sandbox();
        let txt = dir.join("a.txt");
        std::fs::write(&txt, "Hola <mundo> & más\nSegunda").unwrap();
        let docx = dir.join("a.docx");
        convert(&txt, "txt", "docx", &docx).unwrap();
        convert(&docx, "docx", "txt", &dir.join("b.txt")).unwrap();
        assert_eq!(
            read_text(&dir.join("b.txt")).unwrap(),
            "Hola <mundo> & más\r\nSegunda"
        );
        let paragraphs = parse_docx(
            r#"<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Título</w:t></w:r></w:p>"#,
        );
        assert_eq!(markdown(&paragraphs), "## Título");
        assert!(html("a", &paragraphs).contains("<h2>Título</h2>"));
    }
}
