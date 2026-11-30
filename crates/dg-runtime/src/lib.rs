//! Single-actor runtime event loop for DriftGuard.
//!
//! `CoreEngine` is exclusively owned by this loop (zero shared `Arc<Mutex<...>>`).

#![forbid(unsafe_code)]

pub mod ext_server;

use dg_core::{CoreEngine, SideEffect, SystemSignal};
use dg_storage::{Storage, StorageError};
pub use ext_server::{start_ext_server, ExtServerHandle};
use std::sync::Arc;
use std::time::Duration;
use thiserror::Error;
use tokio::sync::mpsc;
use tracing::{debug, info};

#[derive(Debug, Error)]
pub enum RuntimeError {
    #[error("storage error: {0}")]
    Storage(#[from] StorageError),
}

/// Pluggable level-2 idle context probe (audio output & screen change detection).
pub trait IdleProbe: Send + Sync + 'static {
    fn probe(&self) -> (bool, bool);
}

#[derive(Debug, Default)]
pub struct NoopIdleProbe;

impl IdleProbe for NoopIdleProbe {
    fn probe(&self) -> (bool, bool) {
        (false, false)
    }
}

pub struct Runtime {
    engine: CoreEngine,
    storage: Storage,
    idle_probe: Arc<dyn IdleProbe>,
    signal_tx: Option<mpsc::Sender<SystemSignal>>,
    blacklist: Option<tokio::sync::watch::Receiver<dg_core::rules::BlacklistSettings>>,
}

impl Runtime {
    #[must_use]
    pub fn new(engine: CoreEngine, storage: Storage) -> Self {
        Self {
            engine,
            storage,
            idle_probe: Arc::new(NoopIdleProbe),
            signal_tx: None,
            blacklist: None,
        }
    }

    #[must_use]
    pub fn with_idle_probe(
        engine: CoreEngine,
        storage: Storage,
        idle_probe: Arc<dyn IdleProbe>,
        signal_tx: mpsc::Sender<SystemSignal>,
    ) -> Self {
        Self {
            engine,
            storage,
            idle_probe,
            signal_tx: Some(signal_tx),
            blacklist: None,
        }
    }

    pub fn with_blacklist_updates(
        mut self,
        receiver: tokio::sync::watch::Receiver<dg_core::rules::BlacklistSettings>,
    ) -> Self {
        self.blacklist = Some(receiver);
        self
    }

    /// Run the single-owner event loop until a `Shutdown` signal arrives or the channel closes.
    pub async fn run(
        mut self,
        mut signal_rx: mpsc::Receiver<SystemSignal>,
    ) -> Result<(), RuntimeError> {
        info!("DriftGuard runtime actor started");
        let mut saw_shutdown = false;

        while let Some(signal) = signal_rx.recv().await {
            if let Some(rx) = &mut self.blacklist {
                if rx.has_changed().unwrap_or(false) {
                    self.engine.update_blacklist(rx.borrow_and_update().clone());
                }
            }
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
                SideEffect::ProbeIdleContext { utc_ms, mono_ms } => {
                    if let Some(tx) = &self.signal_tx {
                        let probe = Arc::clone(&self.idle_probe);
                        let tx_clone = tx.clone();
                        tokio::spawn(async move {
                            let res = tokio::time::timeout(
                                Duration::from_millis(500),
                                tokio::task::spawn_blocking(move || probe.probe()),
                            )
                            .await;

                            let (has_audio, screen_changed) =
                                res.ok().and_then(Result::ok).unwrap_or((false, false));

                            let _ = tx_clone
                                .send(SystemSignal::IdleContextResult {
                                    utc_ms,
                                    mono_ms,
                                    has_audio,
                                    screen_changed,
                                    is_reading_app: false,
                                })
                                .await;
                        });
                    } else {
                        debug!("level-2 idle context probe requested (no loopback channel)");
                    }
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
    use std::sync::atomic::{AtomicBool, Ordering};
    use tokio::sync::Notify;

    struct MockAudioProbe {
        called: Arc<AtomicBool>,
        notify: Arc<Notify>,
    }

    impl IdleProbe for MockAudioProbe {
        fn probe(&self) -> (bool, bool) {
            self.called.store(true, Ordering::SeqCst);
            self.notify.notify_one();
            (true, false)
        }
    }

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
        runtime.run(rx).await.unwrap();
    }

    #[tokio::test]
    async fn level2_idle_probe_dispatches_and_feeds_back_context() {
        let rules =
            RulesConfig::from_toml_str(include_str!("../../../configs/rules.toml")).unwrap();
        let engine = CoreEngine::new(rules);
        let storage = Storage::open_in_memory().unwrap();
        let (tx, rx) = mpsc::channel(32);

        let called = Arc::new(AtomicBool::new(false));
        let notify = Arc::new(Notify::new());
        let probe = Arc::new(MockAudioProbe {
            called: Arc::clone(&called),
            notify: Arc::clone(&notify),
        });

        let runtime = Runtime::with_idle_probe(engine, storage, probe, tx.clone());
        let handle = tokio::spawn(runtime.run(rx));

        tx.send(SystemSignal::InputTick {
            utc_ms: UtcMs(1_000),
            mono_ms: MonoMs(1_000),
            last_input_tick_ms: 42,
        })
        .await
        .unwrap();
        // Trigger level-2 probe (>= 120s unchanged input)
        tx.send(SystemSignal::InputTick {
            utc_ms: UtcMs(125_000),
            mono_ms: MonoMs(125_000),
            last_input_tick_ms: 42,
        })
        .await
        .unwrap();

        notify.notified().await;
        assert!(called.load(Ordering::SeqCst));

        // Give the spawned probe task a moment to send IdleContextResult before Shutdown.
        tokio::time::sleep(Duration::from_millis(20)).await;
        tx.send(SystemSignal::Shutdown {
            utc_ms: UtcMs(126_000),
            mono_ms: MonoMs(126_000),
        })
        .await
        .unwrap();

        handle.await.unwrap().unwrap();
    }
}
