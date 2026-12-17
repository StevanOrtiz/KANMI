//! What a Luau script refers to: asset ids it loads and the remotes it fires
//! or handles. Plain text analysis, no Studio needed.
use crate::db::models::{AssetRef, RemoteLink};
use regex::Regex;
use std::sync::OnceLock;

fn asset_pattern() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| Regex::new(r"rbxassetid://(\d+)").expect("valid pattern"))
}

fn alias_pattern() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(r"^\s*local\s+([A-Za-z_]\w*)\s*(?::\s*[\w.<>?]+\s*)?=").expect("valid pattern")
    })
}

const FIRES: &str = "FireServer|FireClient|FireAllClients|InvokeServer|InvokeClient";
const HANDLES: &str = "OnServerEvent|OnClientEvent|OnServerInvoke|OnClientInvoke";

fn is_comment(line: &str) -> bool {
    line.trim_start().starts_with("--")
}

/// Every `rbxassetid://` in the code (comments skipped).
pub fn asset_refs(path: &str, source: &str) -> Vec<AssetRef> {
    let mut found = Vec::new();
    for (i, line) in source.lines().enumerate() {
        if is_comment(line) {
            continue;
        }
        for capture in asset_pattern().captures_iter(line) {
            found.push(AssetRef {
                path: path.to_string(),
                line: Some(i as i64 + 1),
                asset_id: capture[1].to_string(),
            });
        }
    }
    found
}

/// Names the script may use for the remote: its own name plus the local
/// variables it was assigned to (`local hit = rs:WaitForChild("Hit")`).
fn names_for(source: &str, remote: &str) -> Vec<String> {
    let mut names = vec![remote.to_string()];
    let mention =
        Regex::new(&format!(r#"["'.]{}\b"#, regex::escape(remote))).expect("valid pattern");
    for line in source.lines().filter(|l| !is_comment(l)) {
        if mention.is_match(line) {
            if let Some(alias) = alias_pattern().captures(line) {
                names.push(alias[1].to_string());
            }
        }
    }
    names.sort();
    names.dedup();
    names
}

/// Whether the script fires and/or handles `remote`.
pub fn remote_roles(source: &str, remote: &str) -> (bool, bool) {
    let names = names_for(source, remote);
    let any = names
        .iter()
        .map(|n| regex::escape(n))
        .collect::<Vec<_>>()
        .join("|");
    let build = |methods: &str| {
        Regex::new(&format!(
            r#"(?:^|[^\w])(?:{any})\s*[:.]\s*(?:{methods})\b|["'](?:{any})["']\s*\)\s*[:.]\s*(?:{methods})\b"#
        ))
        .expect("valid pattern")
    };
    let fires = build(FIRES);
    let handles = build(HANDLES);
    let code: Vec<&str> = source.lines().filter(|l| !is_comment(l)).collect();
    (
        code.iter().any(|l| fires.is_match(l)),
        code.iter().any(|l| handles.is_match(l)),
    )
}

/// Links between one remote and the scripts that touch it.
pub fn remote_links(remote_path: &str, scripts: &[(String, String)]) -> Vec<RemoteLink> {
    let name = remote_path.rsplit('.').next().unwrap_or(remote_path);
    let mut links = Vec::new();
    for (script, source) in scripts {
        if !source.contains(name) {
            continue;
        }
        let (fires, handles) = remote_roles(source, name);
        for (hit, role) in [(fires, "fires"), (handles, "handles")] {
            if hit {
                links.push(RemoteLink {
                    remote: remote_path.to_string(),
                    script: script.clone(),
                    role: role.to_string(),
                });
            }
        }
    }
    links
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_asset_ids_outside_comments() {
        let refs = asset_refs(
            "A.B",
            "local s = 'rbxassetid://123'\n-- rbxassetid://999\nx.Image = \"rbxassetid://45\" .. \"rbxassetid://6\"",
        );
        let ids: Vec<_> = refs.iter().map(|r| r.asset_id.as_str()).collect();
        assert_eq!(ids, ["123", "45", "6"]);
        assert_eq!(refs[0].line, Some(1));
        assert_eq!(refs[1].line, Some(3));
    }

    #[test]
    fn sees_direct_and_aliased_use_of_a_remote() {
        let client = "local hit = ReplicatedStorage:WaitForChild(\"Hit\")\nhit:FireServer(1)";
        assert_eq!(remote_roles(client, "Hit"), (true, false));
        let server = "Remotes.Hit.OnServerEvent:Connect(function() end)";
        assert_eq!(remote_roles(server, "Hit"), (false, true));
        let chained = "rs:WaitForChild(\"Buy\"):FireServer()";
        assert_eq!(remote_roles(chained, "Buy"), (true, false));
    }

    #[test]
    fn ignores_look_alikes_and_comments() {
        assert_eq!(remote_roles("OnHit:FireServer()", "Hit"), (false, false));
        assert_eq!(remote_roles("-- Hit:FireServer()", "Hit"), (false, false));
        assert_eq!(
            remote_roles("local other = 1\nother:FireServer()", "Hit"),
            (false, false)
        );
    }

    #[test]
    fn links_a_remote_to_the_scripts_that_use_it() {
        let scripts = vec![
            (
                "S.Server".to_string(),
                "Hit.OnServerEvent:Connect(f)".to_string(),
            ),
            ("C.Client".to_string(), "Hit:FireServer()".to_string()),
            ("C.Other".to_string(), "print(1)".to_string()),
        ];
        let links = remote_links("ReplicatedStorage.Hit", &scripts);
        let summary: Vec<_> = links
            .iter()
            .map(|l| (l.script.as_str(), l.role.as_str()))
            .collect();
        assert_eq!(summary, [("S.Server", "handles"), ("C.Client", "fires")]);
    }
}
