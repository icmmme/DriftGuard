//! Pure-Rust domain core for DriftGuard.
//!
//! Contains strongly-typed timestamps, privacy wrappers, rule matching,
//! two-level idle state machine, deterministic segment/block engine, and daily summaries.

#![forbid(unsafe_code)]

pub mod adapter;
pub mod block;
pub mod engine;
pub mod idle;
pub mod matcher;
pub mod model;
pub mod plan;
pub mod privacy;
pub mod rules;
pub mod time;

pub use adapter::{extract_context, ActivityContext};
pub use block::{
    apply_user_corrections, build_blocks_and_attributions, verify_ledger_invariants, BlockConfig,
    BuiltBlock, InterleaveTag,
};
pub use engine::{replay_raw_events, summarize_day, CoreEngine};
pub use idle::{IdleContext, IdleLevel, IdleStateMachine};
pub use matcher::{classify_activity, tokenize, MatchDecision, MatchKind};
pub use model::{
    Attribution, AttributionSource, AttributionStatus, Block, CoreError, DailySummary, RawEvent,
    RawEventKind, Segment, SideEffect, SystemSignal,
};
pub use plan::{Plan, RuleCache, RuleCacheEntry, RuleCacheStatus, Todo, UserCorrection};
pub use privacy::Redacted;
pub use rules::{RuleMatch, RulesConfig};
pub use time::{MonoMs, UtcMs};
