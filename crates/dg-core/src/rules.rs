use crate::model::CoreError;
use serde::{Deserialize, Serialize};

pub const CATEGORY_UNIDENTIFIED: &str = "未识别";
pub const CATEGORY_BLACKLISTED: &str = "仅计时（黑名单）";
pub const CATEGORY_POSSIBLE_IDLE: &str = "可能空闲";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct IdleSettings {
    pub default_idle_secs: u64,
    pub reading_idle_secs: u64,
    pub media_idle_secs: u64,
    pub level2_trigger_secs: u64,
}

impl Default for IdleSettings {
    fn default() -> Self {
        Self {
            default_idle_secs: 300,
            reading_idle_secs: 900,
            media_idle_secs: 1200,
            level2_trigger_secs: 120,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlacklistSettings {
    #[serde(default)]
    pub processes: Vec<String>,
    #[serde(default)]
    pub title_keywords: Vec<String>,
    #[serde(default)]
    pub force_all: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReadingSettings {
    #[serde(default)]
    pub processes: Vec<String>,
    #[serde(default)]
    pub title_keywords: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RuleEntry {
    pub id: String,
    pub category: String,
    #[serde(default)]
    pub processes: Vec<String>,
    #[serde(default)]
    pub title_keywords: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuleMatch {
    pub rule_id: String,
    pub category: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RulesConfig {
    pub rule_version: String,
    #[serde(default)]
    pub idle: IdleSettings,
    #[serde(default)]
    pub blacklist: BlacklistSettings,
    #[serde(default)]
    pub reading: ReadingSettings,
    #[serde(default)]
    pub rules: Vec<RuleEntry>,
}

impl RulesConfig {
    pub fn from_toml_str(input: &str) -> Result<Self, CoreError> {
        Ok(toml::from_str(input)?)
    }

    #[must_use]
    pub fn is_blacklisted(&self, process_name: Option<&str>, title: &str) -> bool {
        if self.blacklist.force_all {
            return true;
        }
        let proc_hit = process_name.is_some_and(|p| {
            let p_lower = p.to_lowercase();
            self.blacklist
                .processes
                .iter()
                .any(|b| b.to_lowercase() == p_lower)
        });
        if proc_hit {
            return true;
        }
        let title_lower = title.to_lowercase();
        self.blacklist
            .title_keywords
            .iter()
            .any(|kw| !kw.is_empty() && title_lower.contains(&kw.to_lowercase()))
    }

    #[must_use]
    pub fn is_reading_app(&self, process_name: Option<&str>, title: &str) -> bool {
        let proc_hit = process_name.is_some_and(|p| {
            let p_lower = p.to_lowercase();
            self.reading
                .processes
                .iter()
                .any(|r| r.to_lowercase() == p_lower)
        });
        if proc_hit {
            return true;
        }
        let title_lower = title.to_lowercase();
        self.reading
            .title_keywords
            .iter()
            .any(|kw| !kw.is_empty() && title_lower.contains(&kw.to_lowercase()))
    }

    #[must_use]
    pub fn match_rule(&self, process_name: Option<&str>, title: &str) -> Option<RuleMatch> {
        let proc_lower = process_name.map(str::to_lowercase);
        let title_lower = title.to_lowercase();

        for rule in &self.rules {
            let process_matches = rule.processes.is_empty()
                || proc_lower
                    .as_ref()
                    .is_some_and(|p| rule.processes.iter().any(|rp| rp.to_lowercase() == *p));

            let title_matches = rule.title_keywords.is_empty()
                || rule
                    .title_keywords
                    .iter()
                    .any(|kw| !kw.is_empty() && title_lower.contains(&kw.to_lowercase()));

            let has_selector = !rule.processes.is_empty() || !rule.title_keywords.is_empty();
            if has_selector && process_matches && title_matches {
                return Some(RuleMatch {
                    rule_id: rule.id.clone(),
                    category: rule.category.clone(),
                });
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blacklist_matches_process_or_title_case_insensitively() {
        let cfg = RulesConfig {
            rule_version: "0.1.0".to_string(),
            blacklist: BlacklistSettings {
                processes: vec!["KeePassXC.exe".to_string()],
                title_keywords: vec!["InPrivate".to_string()],
                force_all: false,
            },
            ..Default::default()
        };
        assert!(cfg.is_blacklisted(Some("keepassxc.exe"), "vault"));
        assert!(cfg.is_blacklisted(Some("msedge.exe"), "Bank [InPrivate]"));
        assert!(!cfg.is_blacklisted(Some("code.exe"), "main.rs"));

        let mut forced = cfg;
        forced.blacklist.force_all = true;
        assert!(forced.is_blacklisted(Some("code.exe"), "main.rs"));
        assert!(forced.is_blacklisted(None, ""));
    }

    #[test]
    fn parses_workspace_default_rules_toml() {
        let raw = include_str!("../../../configs/rules.toml");
        let cfg = RulesConfig::from_toml_str(raw).unwrap();
        assert_eq!(cfg.rule_version, "0.1.0");
        assert!(cfg.is_blacklisted(Some("1password.exe"), ""));
        let matched = cfg.match_rule(Some("code.exe"), "driftguard - Visual Studio Code");
        assert_eq!(matched.map(|m| m.rule_id), Some("dev-editors".to_string()));
    }
}
