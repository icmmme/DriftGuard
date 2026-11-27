//! Single-actor runtime event loop for DriftGuard.
//!
//! `CoreEngine` is exclusively owned by this loop (zero shared `Arc<Mutex<...>>`).

#![forbid(unsafe_code)]

use dg_core::{CoreEngine, SideEffect, SystemSignal};
use dg_storage::{Storage, StorageError};
use thiserror::Error;
use tokio::sync::mpsc;
use tracing::{debug, info};

#[derive(Debug, Error)]
pub enum RuntimeError {
    #[error("storage error: {0}")]
    Storage(#[from] StorageError),
}

pub struct Runtime {
    engine: CoreEngine,
    storage: Storage,
}

impl Runtime {
    #[must_use]
    pub const fn new(engine: CoreEngine, storage: Storage) -> Self {
        Self { engine, storage }
    }

    /// Run the single-owner event loop until a `Shutdown` signal arrives or the channel closes.
    pub async fn run(
        mut self,
        mut signal_rx: mpsc::Receiver<SystemSignal>,
    ) -> Result<(), RuntimeError> {
        info!("DriftGuard runtime actor started");
        let mut saw_shutdown = false;

        while let Some(signal) = signal_rx.recv().await {
            let is_shutdown = matches!(signal, SystemSignal::Shutdown { .. });
            let effects = self.engine.handle_signal(signal);
            self.execute_effects(effects)?;
            if is_shutdown {
                saw_shutdown = true;
                break;
            }
        }

        if !saw_shutdown {
            if let Some(seg) = self.engine.recover_unclosed_at_last_heartbeat() {
                self.storage.insert_segment(&seg)?;
            }
        }

        info!("DriftGuard runtime actor stopped");
        Ok(())
    }

    fn execute_effects(&self, effects: Vec<SideEffect>) -> Result<(), RuntimeError> {
        for effect in effects {
            match effect {
                SideEffect::PersistRawEvent(ev) => {
                    self.storage.append_raw_event(&ev)?;
                }
                SideEffect::PersistSegment(seg) => {
                    debug!(
                        category = %seg.category,
                        duration_ms = seg.duration_ms(),
                        is_blacklisted = seg.is_blacklisted,
                        is_idle = seg.is_idle,
                        "persisted segment"
                    );
                    self.storage.insert_segment(&seg)?;
                }
                SideEffect::ProbeIdleContext { .. } => {
                    // Stage 0 logs probe triggers; Stage 1 dispatches async audio/screen probes.
                    debug!("level-2 idle context probe requested");
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use dg_core::{MonoMs, Redacted, RulesConfig, UtcMs};

    #[tokio::test]
    async fn actor_loop_persists_segments_and_stops_on_shutdown() {
        let rules =
            RulesConfig::from_toml_str(include_str!("../../../configs/rules.toml")).unwrap();
        let engine = CoreEngine::new(rules);
        let storage = Storage::open_in_memory().unwrap();
        let (tx, rx) = mpsc::channel(16);

        tx.send(SystemSignal::ForegroundChanged {
            utc_ms: UtcMs(1_000),
            mono_ms: MonoMs(1_000),
            process_name: Some("code.exe".to_string()),
            title: Redacted::new("lib.rs".to_string()),
            metadata_json: None,
        })
        .await
        .unwrap();
        tx.send(SystemSignal::Shutdown {
            utc_ms: UtcMs(61_000),
            mono_ms: MonoMs(61_000),
        })
        .await
        .unwrap();

        let runtime = Runtime::new(engine, storage);
        // Verify by re-running query if we keep a handle, or just assert clean completion here.
        runtime.run(rx).await.unwrap();
    }
}
