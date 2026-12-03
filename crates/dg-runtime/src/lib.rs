//! Single-actor runtime event loop for DriftGuard.
//!
//! `CoreEngine` is exclusively owned by this loop (zero shared `Arc<Mutex<...>>`).

#![forbid(unsafe_code)]

pub mod ext_server;

use dg_core::rules::{
    BlacklistSettings, RulesConfig, CATEGORY_BLACKLISTED, CATEGORY_POSSIBLE_IDLE,
    CATEGORY_UNIDENTIFIED,
};
use dg_core::{
    CoreEngine, IdleContext, IdleLevel, IdleStateMachine, MonoMs, Redacted, SideEffect,
    SystemSignal, UtcMs,
};
use dg_storage::{Storage, StorageError};
pub use ext_server::{start_ext_server, ExtServerHandle};
use std::sync::Arc;
use std::time::Duration;
use thiserror::Error;
use tokio::sync::{mpsc, watch};
use tracing::{debug, info};

#[derive(Debug, Error)]
pub enum RuntimeError {
    #[error("storage error: {0}")]
    Storage(#[from] StorageError),
}

/// Real-time snapshot of the currently unclosed active segment tracked by [`Runtime`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LiveActivityState {
    pub process_name: Option<String>,
    pub title: Option<String>,
    pub category: String,
    pub is_blacklisted: bool,
    pub is_idle: bool,
    pub start_utc_ms: UtcMs,
    pub last_heartbeat_utc_ms: UtcMs,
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

/// Mirrors `CoreEngine`'s unclosed active segment so `Runtime` can broadcast live state
/// without mutating `dg-core` internals.
struct LiveStateTracker {
    idle_sm: IdleStateMachine,
    current: Option<LiveActivityState>,
    last_mono: Option<MonoMs>,
    last_heartbeat: Option<(UtcMs, MonoMs)>,
    is_locked: bool,
    last_foreground: Option<(Option<String>, Option<Redacted<String>>, bool)>,
}

impl LiveStateTracker {
    fn new(rules: &RulesConfig) -> Self {
        Self {
            idle_sm: IdleStateMachine::new(rules.idle.clone()),
            current: None,
            last_mono: None,
            last_heartbeat: None,
            is_locked: false,
            last_foreground: None,
        }
    }

    fn current(&self) -> Option<LiveActivityState> {
        self.current.clone()
    }

    fn clamp_mono(&mut self, mono_ms: MonoMs) -> MonoMs {
        let clamped = match self.last_mono {
            Some(prev) if mono_ms < prev => prev,
            _ => mono_ms,
        };
        self.last_mono = Some(clamped);
        clamped
    }

    fn on_blacklist_updated(&mut self, rules: &RulesConfig) {
        if let Some((process, title, protected)) = &mut self.last_foreground {
            if *protected
                || rules.is_blacklisted(
                    process.as_deref(),
                    title.as_ref().map_or("", |t| t.expose().as_str()),
                )
            {
                *process = None;
                *title = None;
                *protected = true;
                if let Some(active) = self.current.as_mut().filter(|s| !s.is_idle) {
                    active.process_name = None;
                    active.title = None;
                    active.is_blacklisted = true;
                    active.category = CATEGORY_BLACKLISTED.to_string();
                }
            }
        }
    }

    fn on_signal(&mut self, signal: &SystemSignal, rules: &RulesConfig) {
        match signal {
            SystemSignal::ForegroundChanged {
                utc_ms,
                mono_ms,
                process_name,
                title,
                ..
            } => {
                let mono_ms = self.clamp_mono(*mono_ms);
                self.last_heartbeat = Some((*utc_ms, mono_ms));

                let is_blacklisted = rules.is_blacklisted(process_name.as_deref(), title.expose());
                let sanitized_process = if is_blacklisted {
                    None
                } else {
                    process_name.clone()
                };
                let sanitized_title = if is_blacklisted {
                    None
                } else {
                    Some(title.clone())
                };

                self.last_foreground = Some((
                    sanitized_process.clone(),
                    sanitized_title.clone(),
                    is_blacklisted,
                ));

                if !self.is_locked && self.idle_sm.level() != IdleLevel::PossibleIdle {
                    let is_same = self.current.as_ref().is_some_and(|seg| {
                        !seg.is_idle
                            && seg.process_name == sanitized_process
                            && seg.title.as_deref()
                                == sanitized_title.as_ref().map(|t| t.expose().as_str())
                            && seg.is_blacklisted == is_blacklisted
                    });

                    if is_same {
                        if let Some(seg) = &mut self.current {
                            seg.last_heartbeat_utc_ms = *utc_ms;
                        }
                    } else {
                        self.open_foreground_segment(
                            *utc_ms,
                            sanitized_process,
                            sanitized_title,
                            is_blacklisted,
                            rules,
                        );
                    }
                } else if let Some(seg) = &mut self.current {
                    seg.last_heartbeat_utc_ms = *utc_ms;
                }
            }
            SystemSignal::Heartbeat { utc_ms, mono_ms } => {
                let mono_ms = self.clamp_mono(*mono_ms);
                self.last_heartbeat = Some((*utc_ms, mono_ms));
                if let Some(seg) = &mut self.current {
                    seg.last_heartbeat_utc_ms = *utc_ms;
                }
            }
            SystemSignal::InputTick {
                utc_ms,
                mono_ms,
                last_input_tick_ms,
            } => {
                let mono_ms = self.clamp_mono(*mono_ms);
                self.last_heartbeat = Some((*utc_ms, mono_ms));
                let is_reading = self.is_current_reading_app(rules);
                let transition =
                    self.idle_sm
                        .on_input_tick(mono_ms, *last_input_tick_ms, is_reading);
                self.apply_idle_transition(*utc_ms, transition.level, rules);
                if let Some(seg) = &mut self.current {
                    seg.last_heartbeat_utc_ms = *utc_ms;
                }
            }
            SystemSignal::IdleContextResult {
                utc_ms,
                mono_ms,
                has_audio,
                screen_changed,
                is_reading_app,
            } => {
                let mono_ms = self.clamp_mono(*mono_ms);
                let transition = self.idle_sm.on_context_result(
                    mono_ms,
                    IdleContext {
                        has_audio: *has_audio,
                        screen_changed: *screen_changed,
                        is_reading_app: *is_reading_app || self.is_current_reading_app(rules),
                    },
                );
                self.apply_idle_transition(*utc_ms, transition.level, rules);
            }
            SystemSignal::SessionLocked { mono_ms, .. } => {
                let _ = self.clamp_mono(*mono_ms);
                self.is_locked = true;
                self.current = None;
            }
            SystemSignal::SessionUnlocked { utc_ms, mono_ms } => {
                let mono_ms = self.clamp_mono(*mono_ms);
                self.is_locked = false;
                self.last_heartbeat = Some((*utc_ms, mono_ms));
                self.idle_sm.reset_on_unlock(mono_ms);
                if let Some((proc_name, title, is_blacklisted)) = self.last_foreground.clone() {
                    self.open_foreground_segment(*utc_ms, proc_name, title, is_blacklisted, rules);
                }
            }
            SystemSignal::Shutdown { mono_ms, .. } => {
                let _ = self.clamp_mono(*mono_ms);
                self.current = None;
            }
        }
    }

    fn clear(&mut self) {
        self.current = None;
    }

    fn is_current_reading_app(&self, rules: &RulesConfig) -> bool {
        self.last_foreground
            .as_ref()
            .is_some_and(|(proc_name, title, is_blacklisted)| {
                if *is_blacklisted {
                    return false;
                }
                let title_str = title.as_ref().map_or("", |t| t.expose().as_str());
                rules.is_reading_app(proc_name.as_deref(), title_str)
            })
    }

    fn apply_idle_transition(&mut self, utc_ms: UtcMs, level: IdleLevel, rules: &RulesConfig) {
        if self.is_locked {
            return;
        }
        match level {
            IdleLevel::PossibleIdle => {
                let already_idle = self.current.as_ref().is_some_and(|s| s.is_idle);
                if !already_idle {
                    let last_hb = self
                        .last_heartbeat
                        .map_or(utc_ms, |(u, _)| UtcMs(u.as_i64().max(utc_ms.as_i64())));
                    self.current = Some(LiveActivityState {
                        process_name: None,
                        title: None,
                        category: CATEGORY_POSSIBLE_IDLE.to_string(),
                        is_blacklisted: false,
                        is_idle: true,
                        start_utc_ms: utc_ms,
                        last_heartbeat_utc_ms: last_hb,
                    });
                }
            }
            IdleLevel::Active | IdleLevel::Level2Probing => {
                let was_idle = self.current.as_ref().is_some_and(|s| s.is_idle);
                if was_idle {
                    if let Some((proc_name, title, is_blacklisted)) = self.last_foreground.clone() {
                        self.open_foreground_segment(
                            utc_ms,
                            proc_name,
                            title,
                            is_blacklisted,
                            rules,
                        );
                    } else {
                        self.current = None;
                    }
                }
            }
        }
    }

    fn open_foreground_segment(
        &mut self,
        utc_ms: UtcMs,
        process_name: Option<String>,
        title: Option<Redacted<String>>,
        is_blacklisted: bool,
        rules: &RulesConfig,
    ) {
        let (sanitized_process, sanitized_title, category) = if is_blacklisted {
            (None, None, CATEGORY_BLACKLISTED.to_string())
        } else {
            let title_str = title.as_ref().map_or("", |t| t.expose().as_str());
            let category = match rules.match_rule(process_name.as_deref(), title_str) {
                Some(m) => m.category,
                None => CATEGORY_UNIDENTIFIED.to_string(),
            };
            (process_name, title.map(Redacted::into_inner), category)
        };

        let last_hb = self
            .last_heartbeat
            .map_or(utc_ms, |(u, _)| UtcMs(u.as_i64().max(utc_ms.as_i64())));

        self.current = Some(LiveActivityState {
            process_name: sanitized_process,
            title: sanitized_title,
            category,
            is_blacklisted,
            is_idle: false,
            start_utc_ms: utc_ms,
            last_heartbeat_utc_ms: last_hb,
        });
    }
}

pub struct Runtime {
    engine: CoreEngine,
    storage: Storage,
    idle_probe: Arc<dyn IdleProbe>,
    signal_tx: Option<mpsc::Sender<SystemSignal>>,
    blacklist: Option<watch::Receiver<BlacklistSettings>>,
    live_state_tx: Option<watch::Sender<Option<LiveActivityState>>>,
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
            live_state_tx: None,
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
            live_state_tx: None,
        }
    }

    #[must_use]
    pub fn with_blacklist_updates(mut self, receiver: watch::Receiver<BlacklistSettings>) -> Self {
        self.blacklist = Some(receiver);
        self
    }

    #[must_use]
    pub fn with_live_state_sender(mut self, tx: watch::Sender<Option<LiveActivityState>>) -> Self {
        self.live_state_tx = Some(tx);
        self
    }

    /// Run the single-owner event loop until a `Shutdown` signal arrives or the channel closes.
    pub async fn run(
        mut self,
        mut signal_rx: mpsc::Receiver<SystemSignal>,
    ) -> Result<(), RuntimeError> {
        info!("DriftGuard runtime actor started");
        let mut saw_shutdown = false;
        let mut live_tracker = LiveStateTracker::new(self.engine.rules());

        loop {
            tokio::select! {
                maybe_signal = signal_rx.recv() => {
                    let Some(signal) = maybe_signal else {
                        break;
                    };
                    if let Some(rx) = &mut self.blacklist {
                        if rx.has_changed().unwrap_or(false) {
                            let updated = rx.borrow_and_update().clone();
                            self.engine.update_blacklist(updated);
                            live_tracker.on_blacklist_updated(self.engine.rules());
                        }
                    }
                    let is_shutdown = matches!(signal, SystemSignal::Shutdown { .. });
                    live_tracker.on_signal(&signal, self.engine.rules());
                    let effects = self.engine.handle_signal(signal);
                    self.execute_effects(effects)?;
                    self.publish_live_state(&live_tracker);
                    if is_shutdown {
                        saw_shutdown = true;
                        break;
                    }
                }
                updated = recv_blacklist_update(&mut self.blacklist) => {
                    self.engine.update_blacklist(updated);
                    live_tracker.on_blacklist_updated(self.engine.rules());
                    self.publish_live_state(&live_tracker);
                }
            }
        }

        if !saw_shutdown {
            if let Some(seg) = self.engine.recover_unclosed_at_last_heartbeat() {
                self.storage.insert_segment(&seg)?;
            }
            live_tracker.clear();
            self.publish_live_state(&live_tracker);
        }

        info!("DriftGuard runtime actor stopped");
        Ok(())
    }

    fn publish_live_state(&self, tracker: &LiveStateTracker) {
        if let Some(tx) = &self.live_state_tx {
            tx.send_replace(tracker.current());
        }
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

async fn recv_blacklist_update(
    blacklist: &mut Option<watch::Receiver<BlacklistSettings>>,
) -> BlacklistSettings {
    if let Some(rx) = blacklist.as_mut() {
        if rx.changed().await.is_ok() {
            return rx.borrow_and_update().clone();
        }
        *blacklist = None;
    }
    std::future::pending().await
}

#[cfg(test)]
mod tests {
    use super::*;
    use dg_core::{MonoMs, Redacted, RulesConfig, UtcMs};
    use std::error::Error;
    use std::sync::atomic::{AtomicBool, Ordering};
    use tokio::sync::Notify;

    type TestResult = Result<(), Box<dyn Error + Send + Sync>>;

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

    async fn wait_for_live_state<F>(
        rx: &mut watch::Receiver<Option<LiveActivityState>>,
        predicate: F,
    ) -> Result<Option<LiveActivityState>, Box<dyn Error + Send + Sync>>
    where
        F: Fn(Option<&LiveActivityState>) -> bool,
    {
        loop {
            {
                let current = rx.borrow_and_update().clone();
                if predicate(current.as_ref()) {
                    return Ok(current);
                }
            }
            tokio::time::timeout(Duration::from_secs(2), rx.changed()).await??;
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

    #[tokio::test]
    async fn live_state_tracks_foreground_switch_heartbeat_and_lock() -> TestResult {
        let rules = RulesConfig::from_toml_str(include_str!("../../../configs/rules.toml"))?;
        let engine = CoreEngine::new(rules);
        let storage = Storage::open_in_memory()?;
        let (signal_tx, signal_rx) = mpsc::channel(32);
        let (live_tx, mut live_rx) = watch::channel(None);

        let runtime = Runtime::new(engine, storage).with_live_state_sender(live_tx);
        let handle = tokio::spawn(runtime.run(signal_rx));

        signal_tx
            .send(SystemSignal::ForegroundChanged {
                utc_ms: UtcMs(1_000),
                mono_ms: MonoMs(1_000),
                process_name: Some("code.exe".to_string()),
                title: Redacted::new("main.rs".to_string()),
                metadata_json: None,
            })
            .await?;

        let state = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.process_name.as_deref() == Some("code.exe"))
        })
        .await?;
        assert_eq!(
            state,
            Some(LiveActivityState {
                process_name: Some("code.exe".to_string()),
                title: Some("main.rs".to_string()),
                category: "开发工具".to_string(),
                is_blacklisted: false,
                is_idle: false,
                start_utc_ms: UtcMs(1_000),
                last_heartbeat_utc_ms: UtcMs(1_000),
            })
        );

        signal_tx
            .send(SystemSignal::Heartbeat {
                utc_ms: UtcMs(31_000),
                mono_ms: MonoMs(31_000),
            })
            .await?;
        let state = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.last_heartbeat_utc_ms == UtcMs(31_000))
        })
        .await?;
        assert_eq!(state.as_ref().map(|v| v.start_utc_ms), Some(UtcMs(1_000)));

        // Identical foreground updates heartbeat without resetting start_utc_ms.
        signal_tx
            .send(SystemSignal::ForegroundChanged {
                utc_ms: UtcMs(40_000),
                mono_ms: MonoMs(40_000),
                process_name: Some("code.exe".to_string()),
                title: Redacted::new("main.rs".to_string()),
                metadata_json: None,
            })
            .await?;
        let state = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.last_heartbeat_utc_ms == UtcMs(40_000))
        })
        .await?;
        assert_eq!(state.as_ref().map(|v| v.start_utc_ms), Some(UtcMs(1_000)));

        // Switching foreground opens a new live segment.
        signal_tx
            .send(SystemSignal::ForegroundChanged {
                utc_ms: UtcMs(50_000),
                mono_ms: MonoMs(50_000),
                process_name: Some("windowsterminal.exe".to_string()),
                title: Redacted::new("PowerShell".to_string()),
                metadata_json: None,
            })
            .await?;
        let state = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.process_name.as_deref() == Some("windowsterminal.exe"))
        })
        .await?;
        assert_eq!(
            state,
            Some(LiveActivityState {
                process_name: Some("windowsterminal.exe".to_string()),
                title: Some("PowerShell".to_string()),
                category: "终端与构建".to_string(),
                is_blacklisted: false,
                is_idle: false,
                start_utc_ms: UtcMs(50_000),
                last_heartbeat_utc_ms: UtcMs(50_000),
            })
        );

        // Locking clears the live active segment.
        signal_tx
            .send(SystemSignal::SessionLocked {
                utc_ms: UtcMs(60_000),
                mono_ms: MonoMs(60_000),
            })
            .await?;
        let state = wait_for_live_state(&mut live_rx, |s| s.is_none()).await?;
        assert_eq!(state, None);

        // Unlocking restores the last foreground with a fresh start timestamp.
        signal_tx
            .send(SystemSignal::SessionUnlocked {
                utc_ms: UtcMs(90_000),
                mono_ms: MonoMs(90_000),
            })
            .await?;
        let state = wait_for_live_state(&mut live_rx, |s| s.is_some()).await?;
        assert_eq!(
            state,
            Some(LiveActivityState {
                process_name: Some("windowsterminal.exe".to_string()),
                title: Some("PowerShell".to_string()),
                category: "终端与构建".to_string(),
                is_blacklisted: false,
                is_idle: false,
                start_utc_ms: UtcMs(90_000),
                last_heartbeat_utc_ms: UtcMs(90_000),
            })
        );

        signal_tx
            .send(SystemSignal::Shutdown {
                utc_ms: UtcMs(100_000),
                mono_ms: MonoMs(100_000),
            })
            .await?;
        let state = wait_for_live_state(&mut live_rx, |s| s.is_none()).await?;
        assert_eq!(state, None);

        handle.await??;
        Ok(())
    }

    #[tokio::test]
    async fn live_state_tracks_level1_and_level2_idle_transitions() -> TestResult {
        let rules = RulesConfig::from_toml_str(include_str!("../../../configs/rules.toml"))?;
        let engine = CoreEngine::new(rules);
        let storage = Storage::open_in_memory()?;
        let (signal_tx, signal_rx) = mpsc::channel(32);
        let (live_tx, mut live_rx) = watch::channel(None);

        let called = Arc::new(AtomicBool::new(false));
        let notify = Arc::new(Notify::new());
        let probe = Arc::new(MockAudioProbe {
            called: Arc::clone(&called),
            notify: Arc::clone(&notify),
        });

        let runtime = Runtime::with_idle_probe(engine, storage, probe, signal_tx.clone())
            .with_live_state_sender(live_tx);
        let handle = tokio::spawn(runtime.run(signal_rx));

        signal_tx
            .send(SystemSignal::ForegroundChanged {
                utc_ms: UtcMs(1_000),
                mono_ms: MonoMs(1_000),
                process_name: Some("code.exe".to_string()),
                title: Redacted::new("idle-check.rs".to_string()),
                metadata_json: None,
            })
            .await?;
        signal_tx
            .send(SystemSignal::InputTick {
                utc_ms: UtcMs(2_000),
                mono_ms: MonoMs(2_000),
                last_input_tick_ms: 7,
            })
            .await?;
        let active = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.last_heartbeat_utc_ms == UtcMs(2_000) && !v.is_idle)
        })
        .await?;
        assert_eq!(
            active.as_ref().and_then(|v| v.process_name.as_deref()),
            Some("code.exe")
        );

        // Trigger Level 2 probe (>= 120s unchanged input); audio playback extends idle to 1200s.
        signal_tx
            .send(SystemSignal::InputTick {
                utc_ms: UtcMs(125_000),
                mono_ms: MonoMs(125_000),
                last_input_tick_ms: 7,
            })
            .await?;
        notify.notified().await;
        assert!(called.load(Ordering::SeqCst));
        tokio::time::sleep(Duration::from_millis(20)).await;

        // Past default 300s threshold, but audio context keeps activity non-idle until 1200s.
        signal_tx
            .send(SystemSignal::InputTick {
                utc_ms: UtcMs(350_000),
                mono_ms: MonoMs(350_000),
                last_input_tick_ms: 7,
            })
            .await?;
        let probed = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.last_heartbeat_utc_ms == UtcMs(350_000))
        })
        .await?;
        assert_eq!(probed.as_ref().map(|v| v.is_idle), Some(false));

        // Past 1200s threshold -> enters PossibleIdle.
        signal_tx
            .send(SystemSignal::InputTick {
                utc_ms: UtcMs(1_205_000),
                mono_ms: MonoMs(1_205_000),
                last_input_tick_ms: 7,
            })
            .await?;
        let idle = wait_for_live_state(&mut live_rx, |s| s.is_some_and(|v| v.is_idle)).await?;
        assert_eq!(
            idle,
            Some(LiveActivityState {
                process_name: None,
                title: None,
                category: CATEGORY_POSSIBLE_IDLE.to_string(),
                is_blacklisted: false,
                is_idle: true,
                start_utc_ms: UtcMs(1_205_000),
                last_heartbeat_utc_ms: UtcMs(1_205_000),
            })
        );

        // New input returns immediately to the active foreground window.
        signal_tx
            .send(SystemSignal::InputTick {
                utc_ms: UtcMs(1_260_000),
                mono_ms: MonoMs(1_260_000),
                last_input_tick_ms: 99,
            })
            .await?;
        let resumed = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| !v.is_idle && v.start_utc_ms == UtcMs(1_260_000))
        })
        .await?;
        assert_eq!(
            resumed,
            Some(LiveActivityState {
                process_name: Some("code.exe".to_string()),
                title: Some("idle-check.rs".to_string()),
                category: "开发工具".to_string(),
                is_blacklisted: false,
                is_idle: false,
                start_utc_ms: UtcMs(1_260_000),
                last_heartbeat_utc_ms: UtcMs(1_260_000),
            })
        );

        signal_tx
            .send(SystemSignal::Shutdown {
                utc_ms: UtcMs(1_261_000),
                mono_ms: MonoMs(1_261_000),
            })
            .await?;
        handle.await??;
        Ok(())
    }

    #[tokio::test]
    async fn live_state_redacts_blacklisted_and_dynamic_blacklist_updates() -> TestResult {
        let rules = RulesConfig::from_toml_str(include_str!("../../../configs/rules.toml"))?;
        let initial_blacklist = rules.blacklist.clone();
        let engine = CoreEngine::new(rules);
        let storage = Storage::open_in_memory()?;
        let (signal_tx, signal_rx) = mpsc::channel(32);
        let (bl_tx, bl_rx) = watch::channel(initial_blacklist);
        let (live_tx, mut live_rx) = watch::channel(None);

        let runtime = Runtime::new(engine, storage)
            .with_blacklist_updates(bl_rx)
            .with_live_state_sender(live_tx);
        let handle = tokio::spawn(runtime.run(signal_rx));

        // 1. Initially blacklisted process is immediately redacted.
        signal_tx
            .send(SystemSignal::ForegroundChanged {
                utc_ms: UtcMs(1_000),
                mono_ms: MonoMs(1_000),
                process_name: Some("keepassxc.exe".to_string()),
                title: Redacted::new("CANARY_SECRET_PIN".to_string()),
                metadata_json: None,
            })
            .await?;
        let bl_state =
            wait_for_live_state(&mut live_rx, |s| s.is_some_and(|v| v.is_blacklisted)).await?;
        assert_eq!(
            bl_state,
            Some(LiveActivityState {
                process_name: None,
                title: None,
                category: CATEGORY_BLACKLISTED.to_string(),
                is_blacklisted: true,
                is_idle: false,
                start_utc_ms: UtcMs(1_000),
                last_heartbeat_utc_ms: UtcMs(1_000),
            })
        );

        // 2. Non-blacklisted foreground becomes redacted immediately when blacklist_updates arrives.
        signal_tx
            .send(SystemSignal::ForegroundChanged {
                utc_ms: UtcMs(10_000),
                mono_ms: MonoMs(10_000),
                process_name: Some("notepad.exe".to_string()),
                title: Redacted::new("Secret Draft Notes".to_string()),
                metadata_json: None,
            })
            .await?;
        let active_plain = wait_for_live_state(&mut live_rx, |s| {
            s.is_some_and(|v| v.process_name.as_deref() == Some("notepad.exe"))
        })
        .await?;
        assert_eq!(
            active_plain.as_ref().and_then(|v| v.title.as_deref()),
            Some("Secret Draft Notes")
        );

        bl_tx.send(BlacklistSettings {
            processes: vec!["notepad.exe".to_string()],
            title_keywords: Vec::new(),
            force_all: false,
        })?;
        let redacted_live =
            wait_for_live_state(&mut live_rx, |s| s.is_some_and(|v| v.is_blacklisted)).await?;
        assert_eq!(
            redacted_live,
            Some(LiveActivityState {
                process_name: None,
                title: None,
                category: CATEGORY_BLACKLISTED.to_string(),
                is_blacklisted: true,
                is_idle: false,
                start_utc_ms: UtcMs(10_000),
                last_heartbeat_utc_ms: UtcMs(10_000),
            })
        );

        // Dropping signal_tx without Shutdown recovers segment and clears live state to None.
        drop(signal_tx);
        let cleared = wait_for_live_state(&mut live_rx, |s| s.is_none()).await?;
        assert_eq!(cleared, None);

        handle.await??;
        Ok(())
    }
}
