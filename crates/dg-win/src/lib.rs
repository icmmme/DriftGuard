//! Windows collector and OS adapter boundary for DriftGuard.
//!
//! This is the only crate allowed to use `unsafe` Win32 APIs. Raw Win32 handles
//! (`HWND`, `HANDLE`, `HWINEVENTHOOK`) never leave this crate.

pub mod collector;
pub mod foreground;
pub mod input;

pub use collector::{CollectorHandle, WinCollector};
pub use foreground::ForegroundSnapshot;
pub use input::{now_utc_and_mono, read_last_input_tick_ms};
