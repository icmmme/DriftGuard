use crate::privacy::Redacted;
use serde::Deserialize;

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ActivityContext {
    pub process_name: Option<String>,
    pub workspace_or_project: Option<String>,
    pub domain: Option<String>,
    pub url_path: Option<String>,
    pub page_title: Option<String>,
    pub raw_title: Option<String>,
}

#[derive(Deserialize)]
struct MetaUrlPayload {
    url: Option<String>,
}

impl ActivityContext {
    /// Generate a normalized feature key suitable for `RuleCache` lookup/storage.
    #[must_use]
    pub fn feature_key(&self) -> Option<String> {
        if let Some(ws) = &self.workspace_or_project {
            let trimmed = ws.trim();
            if !trimmed.is_empty() {
                return Some(format!("workspace:{}", trimmed.to_lowercase()));
            }
        }
        if let Some(domain) = &self.domain {
            let d_clean = domain.trim().to_lowercase();
            if !d_clean.is_empty() {
                if let Some(path) = &self.url_path {
                    let segs: Vec<&str> = path
                        .split('/')
                        .filter(|s| !s.trim().is_empty())
                        .take(2)
                        .collect();
                    if !segs.is_empty() {
                        return Some(format!("domain_path:{d_clean}/{}", segs.join("/")));
                    }
                }
                return Some(format!("domain:{d_clean}"));
            }
        }
        None
    }

    #[must_use]
    pub fn searchable_text(&self) -> String {
        let mut parts = Vec::new();
        if let Some(p) = &self.process_name {
            parts.push(p.as_str());
        }
        if let Some(w) = &self.workspace_or_project {
            parts.push(w.as_str());
        }
        if let Some(d) = &self.domain {
            parts.push(d.as_str());
        }
        if let Some(path) = &self.url_path {
            parts.push(path.as_str());
        }
        if let Some(pt) = &self.page_title {
            parts.push(pt.as_str());
        }
        if let Some(rt) = &self.raw_title {
            if self.page_title.as_deref() != Some(rt.as_str()) {
                parts.push(rt.as_str());
            }
        }
        parts.join(" ")
    }
}

/// Pure declarative title & metadata extractor for editors, IDEs, and browsers.
#[must_use]
pub fn extract_context(
    process_name: Option<&str>,
    title: Option<&Redacted<String>>,
    metadata_json: Option<&Redacted<String>>,
) -> ActivityContext {
    let raw_title_str = title
        .map(|t| t.expose().trim().to_string())
        .filter(|s| !s.is_empty());
    let proc_lower = process_name.map(str::to_lowercase);

    let mut workspace_or_project = None;
    let mut page_title = None;

    if let Some(rt) = &raw_title_str {
        match proc_lower.as_deref() {
            Some("code.exe" | "cursor.exe") => {
                workspace_or_project = parse_vscode_workspace(rt);
            }
            Some(
                "idea64.exe" | "rustrover64.exe" | "pycharm64.exe" | "goland64.exe" | "clion64.exe"
                | "webstorm64.exe",
            ) => {
                workspace_or_project = parse_jetbrains_project(rt);
            }
            Some("chrome.exe" | "msedge.exe" | "firefox.exe") => {
                page_title = Some(strip_browser_suffix(rt));
            }
            _ => {}
        }
    }

    let (domain, url_path) = metadata_json
        .and_then(|m| serde_json::from_str::<MetaUrlPayload>(m.expose()).ok())
        .and_then(|p| p.url)
        .map(|u| parse_url_domain_and_path(&u))
        .unwrap_or((None, None));

    ActivityContext {
        process_name: process_name.map(ToOwned::to_owned),
        workspace_or_project,
        domain,
        url_path,
        page_title,
        raw_title: raw_title_str,
    }
}

fn parse_vscode_workspace(title: &str) -> Option<String> {
    let mut parts: Vec<&str> = title.split(" - ").map(str::trim).collect();
    if let Some(last) = parts.last() {
        if last.eq_ignore_ascii_case("Visual Studio Code") || last.eq_ignore_ascii_case("Cursor") {
            parts.pop();
        }
    }
    if parts.len() >= 2 {
        let candidate = parts.last()?.trim();
        let cleaned = candidate
            .strip_suffix(" (Workspace)")
            .unwrap_or(candidate)
            .trim();
        if !cleaned.is_empty() && !cleaned.eq_ignore_ascii_case("Welcome") {
            return Some(cleaned.to_string());
        }
    } else if parts.len() == 1 {
        let only = parts[0].trim();
        if !only.is_empty()
            && !only.eq_ignore_ascii_case("Welcome")
            && !only.eq_ignore_ascii_case("Visual Studio Code")
            && !only.eq_ignore_ascii_case("Cursor")
        {
            return Some(only.to_string());
        }
    }
    None
}

fn parse_jetbrains_project(title: &str) -> Option<String> {
    let first = title
        .split(" – ")
        .next()
        .and_then(|s| s.split(" - ").next())
        .map(str::trim)?;
    if first.is_empty() {
        None
    } else {
        Some(first.to_string())
    }
}

fn strip_browser_suffix(title: &str) -> String {
    let suffixes = [
        " - Google Chrome",
        " - Microsoft Edge",
        " - Mozilla Firefox",
        " - Personal - Microsoft Edge",
    ];
    let mut current = title.trim();
    for suffix in suffixes {
        if let Some(stripped) = current.strip_suffix(suffix) {
            current = stripped.trim();
        }
    }
    current.to_string()
}

fn parse_url_domain_and_path(url: &str) -> (Option<String>, Option<String>) {
    let without_scheme = url.split_once("://").map_or(url, |(_, rest)| rest);
    let without_query = without_scheme
        .split(['?', '#'])
        .next()
        .unwrap_or(without_scheme);
    let (host, path) = match without_query.split_once('/') {
        Some((h, p)) => (
            h.trim().to_lowercase(),
            Some(format!("/{}", p.trim_start_matches('/'))),
        ),
        None => (without_query.trim().to_lowercase(), None),
    };
    if host.is_empty() {
        (None, None)
    } else {
        (Some(host), path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_vscode_jetbrains_and_browser_contexts() {
        let code_ctx = extract_context(
            Some("code.exe"),
            Some(&Redacted::new(
                "engine.rs - Timanage - Visual Studio Code".to_string(),
            )),
            None,
        );
        assert_eq!(code_ctx.workspace_or_project.as_deref(), Some("Timanage"));
        assert_eq!(
            code_ctx.feature_key().as_deref(),
            Some("workspace:timanage")
        );

        let jb_ctx = extract_context(
            Some("rustrover64.exe"),
            Some(&Redacted::new("driftguard – lib.rs".to_string())),
            None,
        );
        assert_eq!(jb_ctx.workspace_or_project.as_deref(), Some("driftguard"));

        let browser_ctx = extract_context(
            Some("msedge.exe"),
            Some(&Redacted::new(
                "LeetCode 146 LRU Cache - Google Chrome".to_string(),
            )),
            Some(&Redacted::new(
                r#"{"url":"https://leetcode.cn/problems/lru-cache/description/"}"#.to_string(),
            )),
        );
        assert_eq!(browser_ctx.domain.as_deref(), Some("leetcode.cn"));
        assert_eq!(
            browser_ctx.feature_key().as_deref(),
            Some("domain_path:leetcode.cn/problems/lru-cache")
        );
    }
}
