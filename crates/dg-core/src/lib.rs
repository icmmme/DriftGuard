//! Pure-Rust domain core for DriftGuard.
//!
//! Contains strongly-typed timestamps, privacy wrappers, rule matching,
//! two-level idle state machine, deterministic segment/block engine, and daily summaries.

#![forbid(unsafe_code)]

pub mod engine;
pub mod idle;
pub mod model;
pub mod privacy;
pub mod rules;
pub mod time;

pub use engine::CoreEngine;
pub use idle::{IdleContext, IdleLevel, IdleStateMachine};
pub use model::{
    Attribution, Block, CoreError, DailySummary, RawEvent, RawEventKind, Segment, SideEffect,
    SystemSignal,
};
pub use privacy::Redacted;
pub use rules::{RuleMatch, RulesConfig};
pub use time::{MonoMs, UtcMs};
