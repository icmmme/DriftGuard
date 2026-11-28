use dg_core::{AttributionStatus, BuiltBlock};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OutboundPrivacyLevel {
    LocalOnly,
    TextOnly,
    AllowScreenshots,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BudgetConfig {
    pub max_daily_tokens: u64,
    pub max_daily_screenshots: u32,
    pub min_block_duration_ms: u64,
    pub max_confidence_for_upgrade: f32,
}

impl Default for BudgetConfig {
    fn default() -> Self {
        Self {
            max_daily_tokens: 200_000,
            max_daily_screenshots: 100,
            min_block_duration_ms: 120_000, // 2 minutes
            max_confidence_for_upgrade: 0.75,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct DailyBudgetUsage {
    pub date: String,
    pub tokens_used: u64,
    pub screenshots_used: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct EscalationCandidate {
    pub block_key: String,
    pub duration_ms: u64,
    pub current_confidence: f32,
    pub priority_score: f64,
}

/// Select and prioritize uncertain activity blocks eligible for depth-layer LLM escalation.
///
/// Priority: `duration_ms * (1.0 - confidence)` descending so long, ambiguous blocks
/// are analyzed before tiny fragments.
#[must_use]
pub fn select_escalation_queue(
    blocks: &[BuiltBlock],
    usage: &DailyBudgetUsage,
    cfg: &BudgetConfig,
    level: OutboundPrivacyLevel,
) -> Vec<EscalationCandidate> {
    if level == OutboundPrivacyLevel::LocalOnly || usage.tokens_used >= cfg.max_daily_tokens {
        return Vec::new();
    }

    let mut candidates = Vec::new();
    for bb in blocks {
        if bb.block.merge_reason == "idle_block" || bb.block.merge_reason == "blacklisted_block" {
            continue;
        }
        let dur = bb.duration_ms();
        if dur < cfg.min_block_duration_ms {
            continue;
        }
        if bb
            .attributions
            .iter()
            .all(|a| a.status == AttributionStatus::Final)
        {
            continue;
        }

        let max_conf = bb
            .attributions
            .iter()
            .map(|a| a.confidence)
            .fold(0.0_f32, f32::max);
        if max_conf >= cfg.max_confidence_for_upgrade {
            continue;
        }

        let uncertainty = f64::from((1.0_f32 - max_conf).clamp(0.0, 1.0));
        let score = (dur as f64) * uncertainty;
        candidates.push(EscalationCandidate {
            block_key: bb.block_key.clone(),
            duration_ms: dur,
            current_confidence: max_conf,
            priority_score: score,
        });
    }

    candidates.sort_by(|a, b| b.priority_score.total_cmp(&a.priority_score));
    candidates
}

#[cfg(test)]
mod tests {
    use super::*;
    use dg_core::{Attribution, AttributionSource, Block, MonoMs, UtcMs};

    fn mk_block(key: &str, dur_ms: u64, confidence: f32, status: AttributionStatus) -> BuiltBlock {
        BuiltBlock {
            block_key: key.to_string(),
            block: Block {
                start_utc_ms: UtcMs(0),
                end_utc_ms: UtcMs(i64::try_from(dur_ms).unwrap()),
                start_mono_ms: MonoMs(0),
                end_mono_ms: MonoMs(dur_ms),
                merge_reason: "contiguous_activity_block".to_string(),
            },
            attributions: vec![Attribution {
                plan_id: "category:未识别".to_string(),
                duration_ms: dur_ms,
                status,
                source: AttributionSource::Rule,
                confidence,
                evidence: "test".to_string(),
            }],
            interleave_summary: Vec::new(),
            segment_count: 1,
        }
    }

    #[test]
    fn local_only_or_exhausted_budget_returns_empty_queue() {
        let blocks = vec![mk_block("b1", 600_000, 0.2, AttributionStatus::Tentative)];
        let cfg = BudgetConfig::default();

        let q_local = select_escalation_queue(
            &blocks,
            &DailyBudgetUsage::default(),
            &cfg,
            OutboundPrivacyLevel::LocalOnly,
        );
        assert!(q_local.is_empty());

        let q_exhausted = select_escalation_queue(
            &blocks,
            &DailyBudgetUsage {
                date: "2026-11-28".to_string(),
                tokens_used: 200_000,
                screenshots_used: 0,
            },
            &cfg,
            OutboundPrivacyLevel::TextOnly,
        );
        assert!(q_exhausted.is_empty());
    }

    #[test]
    fn prioritizes_long_uncertain_blocks_ahead_of_short_fragments() {
        let blocks = vec![
            mk_block("short", 150_000, 0.3, AttributionStatus::Tentative),
            mk_block("too_short", 60_000, 0.0, AttributionStatus::Tentative),
            mk_block("already_sure", 900_000, 0.9, AttributionStatus::Tentative),
            mk_block(
                "long_uncertain",
                1_200_000,
                0.1,
                AttributionStatus::Tentative,
            ),
        ];
        let q = select_escalation_queue(
            &blocks,
            &DailyBudgetUsage::default(),
            &BudgetConfig::default(),
            OutboundPrivacyLevel::TextOnly,
        );
        assert_eq!(q.len(), 2);
        assert_eq!(q[0].block_key, "long_uncertain");
        assert_eq!(q[1].block_key, "short");
    }
}
