//! Read-only bridge to Roblox Studio's built-in MCP server.
//!
//! KANMI launches the server Roblox installs (`%LOCALAPPDATA%\Roblox\mcp.bat`),
//! talks to it over stdio and may only call the tools in [`READ_ONLY`]. It
//! never writes to the place, never runs Luau and sends no source code
//! anywhere: scripts are read, analysed here and only their sizes, hashes and
//! findings are stored.
use crate::db::models::{Finding, RemoteInfo, ScanData, ScriptInfo, StudioInfo};
use crate::error::{AppError, AppResult};
use crate::usage;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::Duration;

/// The only tools KANMI will ever call.
pub const READ_ONLY: [&str; 6] = [
    "list_roblox_studios",
    "get_studio_state",
    "search_game_tree",
    "inspect_instance",
    "script_read",
    "script_grep",
];

/// Most scripts read in one scan, so a huge place cannot hang the app.
const MAX_SCRIPTS: usize = 250;
const CALL_TIMEOUT: Duration = Duration::from_secs(20);

pub struct Client {
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<String>,
    next_id: u64,
}

impl Drop for Client {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn unavailable() -> AppError {
    AppError::Validation(
        "No se pudo conectar con Roblox Studio. Ábrelo y activa «Enable Studio as MCP server» en Assistant > Manage MCP Servers.".into(),
    )
}

#[cfg(windows)]
fn launcher() -> Option<Command> {
    use std::os::windows::process::CommandExt;
    let bat = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA")?)
        .join("Roblox")
        .join("mcp.bat");
    if !bat.exists() {
        return None;
    }
    let mut command = Command::new("cmd.exe");
    command.arg("/c").arg(bat);
    // No console window flashing on screen.
    command.creation_flags(0x0800_0000);
    Some(command)
}

#[cfg(not(windows))]
fn launcher() -> Option<Command> {
    let exe = std::path::Path::new("/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP");
    exe.exists().then(|| Command::new(exe))
}

impl Client {
    pub fn connect() -> AppResult<Client> {
        let mut command = launcher().ok_or_else(unavailable)?;
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| unavailable())?;
        let stdin = child.stdin.take().ok_or_else(unavailable)?;
        let stdout = child.stdout.take().ok_or_else(unavailable)?;
        let (sender, lines) = mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if sender.send(line).is_err() {
                    break;
                }
            }
        });
        let mut client = Client {
            child,
            stdin,
            lines,
            next_id: 1,
        };
        client.request(
            "initialize",
            json!({
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": { "name": "kanmi", "version": env!("CARGO_PKG_VERSION") }
            }),
        )?;
        client.notify("notifications/initialized")?;
        Ok(client)
    }

    fn send(&mut self, message: &Value) -> AppResult<()> {
        writeln!(self.stdin, "{message}")?;
        self.stdin.flush()?;
        Ok(())
    }

    fn notify(&mut self, method: &str) -> AppResult<()> {
        self.send(&json!({ "jsonrpc": "2.0", "method": method }))
    }

    fn request(&mut self, method: &str, params: Value) -> AppResult<Value> {
        let id = self.next_id;
        self.next_id += 1;
        self.send(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))?;
        loop {
            let line = self
                .lines
                .recv_timeout(CALL_TIMEOUT)
                .map_err(|_| unavailable())?;
            let Ok(message) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            if message["id"] != json!(id) {
                continue;
            }
            if message.get("error").is_some() {
                return Err(unavailable());
            }
            return Ok(message["result"].clone());
        }
    }

    /// Calls a read-only tool and returns its text output.
    pub fn call(&mut self, tool: &str, arguments: Value) -> AppResult<String> {
        if !READ_ONLY.contains(&tool) {
            return Err(AppError::Validation(format!(
                "KANMI solo lee Studio: la herramienta {tool} no está permitida."
            )));
        }
        let result = self.request(
            "tools/call",
            json!({ "name": tool, "arguments": arguments }),
        )?;
        let text = result["content"][0]["text"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        if result["isError"] == json!(true) {
            return Err(AppError::Validation(text));
        }
        Ok(text)
    }

    pub fn studios(&mut self) -> AppResult<Vec<StudioInfo>> {
        let text = self.call("list_roblox_studios", json!({}))?;
        Ok(parse_studios(&text))
    }

    fn tree(&mut self, studio: &str, class: &str, limit: u32) -> AppResult<Vec<Node>> {
        let text = self.call(
            "search_game_tree",
            json!({
                "studio_id": studio,
                "datamodel_type": "Edit",
                "instance_type": class,
                "head_limit": limit,
                "max_depth": 10
            }),
        )?;
        // "No instances found..." is a normal answer, not JSON.
        Ok(serde_json::from_str::<Vec<Node>>(&text).unwrap_or_default())
    }
}

#[derive(Debug, serde::Deserialize)]
struct Node {
    #[serde(rename = "fullPath")]
    full_path: String,
    #[serde(rename = "className")]
    class_name: String,
}

pub fn parse_studios(text: &str) -> Vec<StudioInfo> {
    let Ok(value) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    value["studios"]
        .as_array()
        .map(|list| {
            list.iter()
                .filter_map(|s| {
                    // A Studio on its start page has no place to read.
                    if s["mode"].as_str() == Some("Unavailable") {
                        return None;
                    }
                    Some(StudioInfo {
                        id: s["id"].as_str()?.to_string(),
                        name: s["name"].as_str().unwrap_or_default().to_string(),
                        place_id: s["placeId"].as_i64().map(|p| p.to_string()),
                        mode: s["mode"].as_str().unwrap_or_default().to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Source text without the `   12→` line-number gutter `script_read` adds.
pub fn strip_gutter(text: &str) -> String {
    text.lines()
        .map(|line| match line.split_once('→') {
            Some((number, code)) if number.trim().chars().all(|c| c.is_ascii_digit()) => code,
            _ => line,
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// 64-bit FNV-1a, enough to notice that a script changed between scans.
pub fn fingerprint(text: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// Positions where `name(` is called as a bare global (not `task.wait(` or `x:wait(`).
fn bare_calls(line: &str, name: &str) -> bool {
    let needle = format!("{name}(");
    let mut from = 0;
    while let Some(i) = line[from..].find(&needle) {
        let at = from + i;
        let before = line[..at].chars().next_back();
        if !before.is_some_and(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | ':')) {
            return true;
        }
        from = at + needle.len();
    }
    false
}

/// `Instance.new("Part", parent)`: a second argument sets Parent before the
/// properties and is slow and deprecated.
fn instance_new_with_parent(line: &str) -> bool {
    let Some(start) = line.find("Instance.new(") else {
        return false;
    };
    let mut depth = 0;
    for c in line[start + "Instance.new".len()..].chars() {
        match c {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return false;
                }
            }
            ',' if depth == 1 => return true,
            _ => {}
        }
    }
    false
}

fn finding(path: &str, line: Option<i64>, rule: &str, severity: &str) -> Finding {
    Finding {
        path: path.to_string(),
        line,
        rule: rule.to_string(),
        severity: severity.to_string(),
    }
}

/// Static checks on one script. Messages live in the frontend, keyed by `rule`.
pub fn analyze(path: &str, class_name: &str, source: &str) -> Vec<Finding> {
    let mut found = Vec::new();
    let lines: Vec<&str> = source.lines().collect();
    let code = |line: &str| line.trim_start().starts_with("--");
    let has = |needles: &[&str]| needles.iter().any(|n| source.contains(n));

    for (i, line) in lines.iter().enumerate() {
        if code(line) {
            continue;
        }
        let n = Some(i as i64 + 1);
        for (call, rule) in [
            ("wait", "deprecated-wait"),
            ("spawn", "deprecated-spawn"),
            ("delay", "deprecated-delay"),
        ] {
            if bare_calls(line, call) {
                found.push(finding(path, n, rule, "warning"));
            }
        }
        if line.contains(":connect(") || line.contains(":disconnect(") {
            found.push(finding(path, n, "deprecated-connect", "warning"));
        }
        if instance_new_with_parent(line) {
            found.push(finding(path, n, "instance-parent-arg", "warning"));
        }
        if class_name == "Script" && line.contains("LocalPlayer") {
            found.push(finding(path, n, "server-localplayer", "error"));
        }
    }

    let handler = lines
        .iter()
        .position(|l| !code(l) && (l.contains("OnServerEvent") || l.contains("OnServerInvoke")));
    if let Some(i) = handler {
        if !has(&["typeof(", "type(", "assert(", ":IsA(", "t.check"]) {
            found.push(finding(
                path,
                Some(i as i64 + 1),
                "remote-unvalidated",
                "error",
            ));
        }
    }
    let store = lines.iter().position(|l| {
        !code(l)
            && ["GetAsync(", "SetAsync(", "UpdateAsync(", "IncrementAsync("]
                .iter()
                .any(|c| l.contains(c))
    });
    if let Some(i) = store {
        if !source.contains("pcall(") {
            found.push(finding(
                path,
                Some(i as i64 + 1),
                "datastore-no-pcall",
                "error",
            ));
        }
    }
    if lines.len() > 600 {
        found.push(finding(path, None, "large-script", "info"));
    }
    found
}

/// Reads the open place and builds the scan. Nothing is written to Studio.
pub fn scan(preferred_place: Option<&str>) -> AppResult<ScanData> {
    let mut client = Client::connect()?;
    let studios = client.studios()?;
    let studio = match preferred_place {
        Some(place) => studios
            .iter()
            .find(|s| s.place_id.as_deref() == Some(place))
            .ok_or_else(|| {
                AppError::Validation(format!(
                    "El lugar {place} no está abierto en Studio. Ábrelo y vuelve a intentar."
                ))
            })?,
        None => studios.first().ok_or_else(unavailable)?,
    }
    .clone();

    let nodes = client.tree(&studio.id, "LuaSourceContainer", 2000)?;
    let mut scripts = Vec::new();
    let mut findings = Vec::new();
    let mut sources: Vec<(String, String)> = Vec::new();
    let mut asset_refs = Vec::new();
    for node in nodes.iter().take(MAX_SCRIPTS) {
        let text = client.call(
            "script_read",
            json!({ "studio_id": studio.id, "target_file": format!("game.{}", node.full_path) }),
        )?;
        let source = strip_gutter(&text);
        asset_refs.extend(usage::asset_refs(&node.full_path, &source));
        scripts.push(ScriptInfo {
            path: node.full_path.clone(),
            class_name: node.class_name.clone(),
            lines: source.lines().count() as i64,
            hash: fingerprint(&source),
        });
        findings.extend(analyze(&node.full_path, &node.class_name, &source));
        sources.push((node.full_path.clone(), source));
    }

    let mut remotes = Vec::new();
    let mut remote_links = Vec::new();
    for class in ["RemoteEvent", "RemoteFunction", "UnreliableRemoteEvent"] {
        for node in client.tree(&studio.id, class, 500)? {
            if node.full_path.starts_with("RobloxReplicatedStorage") {
                continue;
            }
            let links = usage::remote_links(&node.full_path, &sources);
            remotes.push(RemoteInfo {
                used: links.iter().any(|l| l.role == "handles"),
                path: node.full_path,
                class_name: node.class_name,
            });
            remote_links.extend(links);
        }
    }
    Ok(ScanData {
        studio_name: studio.name,
        place_id: studio.place_id,
        truncated: nodes.len() > MAX_SCRIPTS,
        scripts,
        remotes,
        findings,
        asset_refs,
        remote_links,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules(class: &str, source: &str) -> Vec<String> {
        analyze("A.B", class, source)
            .into_iter()
            .map(|f| f.rule)
            .collect()
    }

    #[test]
    fn flags_deprecated_globals_but_not_task_library() {
        assert_eq!(
            rules(
                "Script",
                "wait(1)\ntask.wait(1)\nobj:wait()\nspawn(f)\ntask.spawn(f)"
            ),
            ["deprecated-wait", "deprecated-spawn"]
        );
        assert!(rules("Script", "-- wait(1)").is_empty());
        assert!(rules("Script", "local awaiting = 1").is_empty());
    }

    #[test]
    fn flags_old_api_shapes() {
        assert_eq!(
            rules(
                "Script",
                "e:connect(f)\nlocal p = Instance.new(\"Part\", workspace)"
            ),
            ["deprecated-connect", "instance-parent-arg"]
        );
        assert!(rules("Script", "Instance.new(\"Part\")").is_empty());
        assert!(rules("Script", "Instance.new(\"Part\"); f(a, b)").is_empty());
    }

    #[test]
    fn flags_unvalidated_remotes_and_unsafe_data() {
        assert_eq!(
            rules("Script", "remote.OnServerEvent:Connect(function(p, n) end)"),
            ["remote-unvalidated"]
        );
        assert!(rules(
            "Script",
            "remote.OnServerEvent:Connect(function(p, n) assert(typeof(n) == 'number') end)"
        )
        .is_empty());
        assert_eq!(
            rules("Script", "store:SetAsync(k, v)"),
            ["datastore-no-pcall"]
        );
        assert!(rules("Script", "pcall(function() store:SetAsync(k, v) end)").is_empty());
        assert_eq!(
            rules("Script", "local p = Players.LocalPlayer"),
            ["server-localplayer"]
        );
        assert!(rules("LocalScript", "local p = Players.LocalPlayer").is_empty());
    }

    #[test]
    fn reads_script_output_and_studio_list() {
        assert_eq!(
            strip_gutter("     1→local a = 1\n    10→\treturn a"),
            "local a = 1\n\treturn a"
        );
        assert_eq!(fingerprint("a"), fingerprint("a"));
        assert_ne!(fingerprint("a"), fingerprint("b"));
        let studios = parse_studios(
            r#"{"studios":[{"id":"x","mode":"Edit","name":"kamehouse","placeId":83172652744161}]}"#,
        );
        assert_eq!(studios[0].place_id.as_deref(), Some("83172652744161"));
        assert!(parse_studios("nonsense").is_empty());
        let idle = r#"{"studios":[{"id":"y","mode":"Unavailable","name":null,"state":"Place is not open"}]}"#;
        assert!(parse_studios(idle).is_empty());
    }

    /// Needs Studio open with "Enable Studio as MCP server". Run with `--ignored`.
    #[test]
    #[ignore]
    fn reads_the_place_open_in_studio() {
        let data = scan(None).expect("scan");
        println!(
            "{}: {} scripts, {} remotes, {} findings",
            data.studio_name,
            data.scripts.len(),
            data.remotes.len(),
            data.findings.len()
        );
        for link in &data.remote_links {
            println!("{} {} {}", link.remote, link.role, link.script);
        }
        for r in &data.asset_refs {
            println!("asset {} at {}:{}", r.asset_id, r.path, r.line.unwrap_or(0));
        }
        for f in &data.findings {
            println!("finding {} {} {}", f.rule, f.severity, f.path);
        }
        assert!(!data.studio_name.is_empty());
    }

    #[test]
    fn only_read_tools_are_allowed() {
        for write in [
            "execute_luau",
            "multi_edit",
            "insert_asset",
            "save_place",
            "open_place",
        ] {
            assert!(!READ_ONLY.contains(&write));
        }
    }
}
