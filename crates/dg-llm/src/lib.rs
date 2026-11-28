//! Depth-layer LLM integration, outbound sanitizer, and budget scheduler for DriftGuard.

#![forbid(unsafe_code)]

pub mod budget;
pub mod client;
pub mod sanitizer;

pub use budget::{
    select_escalation_queue, BudgetConfig, DailyBudgetUsage, EscalationCandidate,
    OutboundPrivacyLevel,
};
pub use client::{
    parse_classification_json, BlockClassification, LlmClient, LlmConfig, LlmError, ModelEndpoint,
    OutboundAuditRecord,
};
pub use sanitizer::sanitize_outbound_text;
