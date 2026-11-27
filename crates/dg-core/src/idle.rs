use crate::rules::IdleSettings;
use crate::time::MonoMs;
use std::collections::VecDeque;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct IdleContext {
    pub has_audio: bool,
    pub screen_changed: bool,
    pub is_reading_app: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IdleLevel {
    Active,
    Level2Probing,
    PossibleIdle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct IdleTransition {
    pub level: IdleLevel,
    pub should_probe_context: bool,
}

#[derive(Debug, Clone)]
pub struct IdleStateMachine {
    settings: IdleSettings,
    last_input_tick_ms: Option<u64>,
    last_active_mono: Option<MonoMs>,
    inactive_since_mono: Option<MonoMs>,
    active_window: VecDeque<bool>,
    latest_context: IdleContext,
    probe_requested: bool,
    level: IdleLevel,
}

impl IdleStateMachine {
    #[must_use]
    pub fn new(settings: IdleSettings) -> Self {
        Self {
            settings,
            last_input_tick_ms: None,
            last_active_mono: None,
            inactive_since_mono: None,
            active_window: VecDeque::with_capacity(60),
            latest_context: IdleContext::default(),
            probe_requested: false,
            level: IdleLevel::Active,
        }
    }

    #[must_use]
    pub const fn level(&self) -> IdleLevel {
        self.level
    }

    #[must_use]
    pub fn active_density(&self) -> f32 {
        if self.active_window.is_empty() {
            return 0.0;
        }
        let active_count = self.active_window.iter().filter(|&&b| b).count();
        active_count as f32 / self.active_window.len() as f32
    }

    pub fn reset_on_unlock(&mut self, mono_ms: MonoMs) {
        self.inactive_since_mono = Some(mono_ms);
        self.probe_requested = false;
        self.latest_context = IdleContext::default();
        self.level = IdleLevel::Active;
    }

    pub fn on_input_tick(
        &mut self,
        mono_ms: MonoMs,
        last_input_tick_ms: u64,
        is_reading_app: bool,
    ) -> IdleTransition {
        let input_changed = self
            .last_input_tick_ms
            .is_none_or(|prev| prev != last_input_tick_ms);
        self.last_input_tick_ms = Some(last_input_tick_ms);

        if self.active_window.len() >= 60 {
            self.active_window.pop_front();
        }
        self.active_window.push_back(input_changed);

        if input_changed {
            self.last_active_mono = Some(mono_ms);
            self.inactive_since_mono = None;
            self.probe_requested = false;
            self.latest_context = IdleContext::default();
            self.level = IdleLevel::Active;
            return IdleTransition {
                level: self.level,
                should_probe_context: false,
            };
        }

        let start_candidate = self.last_active_mono.unwrap_or(mono_ms);
        let since = *self.inactive_since_mono.get_or_insert(start_candidate);
        self.evaluate_elapsed(since, mono_ms, is_reading_app)
    }

    pub fn on_context_result(&mut self, mono_ms: MonoMs, context: IdleContext) -> IdleTransition {
        self.latest_context = context;
        match self.inactive_since_mono {
            Some(since) => self.evaluate_elapsed(since, mono_ms, context.is_reading_app),
            None => IdleTransition {
                level: self.level,
                should_probe_context: false,
            },
        }
    }

    fn evaluate_elapsed(
        &mut self,
        since: MonoMs,
        now: MonoMs,
        is_reading_app: bool,
    ) -> IdleTransition {
        let elapsed_secs = MonoMs::saturating_duration_ms(since, now) / 1000;
        let mut should_probe_context = false;

        if elapsed_secs >= self.settings.level2_trigger_secs && !self.probe_requested {
            self.probe_requested = true;
            should_probe_context = true;
            if self.level == IdleLevel::Active {
                self.level = IdleLevel::Level2Probing;
            }
        }

        let threshold_secs = if self.latest_context.has_audio || self.latest_context.screen_changed
        {
            self.settings.media_idle_secs
        } else if self.latest_context.is_reading_app || is_reading_app {
            self.settings.reading_idle_secs
        } else {
            self.settings.default_idle_secs
        };

        if elapsed_secs >= threshold_secs {
            self.level = IdleLevel::PossibleIdle;
        } else if self.level == IdleLevel::PossibleIdle {
            self.level = if self.probe_requested {
                IdleLevel::Level2Probing
            } else {
                IdleLevel::Active
            };
        }

        IdleTransition {
            level: self.level,
            should_probe_context,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_level_idle_triggers_probe_then_idle_with_media_extension() {
        let mut sm = IdleStateMachine::new(IdleSettings {
            default_idle_secs: 300,
            reading_idle_secs: 900,
            media_idle_secs: 1200,
            level2_trigger_secs: 120,
        });

        let t0 = sm.on_input_tick(MonoMs(0), 100, false);
        assert_eq!(t0.level, IdleLevel::Active);

        // No input for 120s -> triggers level 2 probe
        let t1 = sm.on_input_tick(MonoMs(120_000), 100, false);
        assert_eq!(t1.level, IdleLevel::Level2Probing);
        assert!(t1.should_probe_context);

        // Audio playing extends threshold from 300s to 1200s
        let t2 = sm.on_context_result(
            MonoMs(350_000),
            IdleContext {
                has_audio: true,
                screen_changed: false,
                is_reading_app: false,
            },
        );
        assert_eq!(t2.level, IdleLevel::Level2Probing);

        // At 1200s still no input -> PossibleIdle even while playing
        let t3 = sm.on_input_tick(MonoMs(1_200_000), 100, false);
        assert_eq!(t3.level, IdleLevel::PossibleIdle);

        // New input returns immediately to Active
        let t4 = sm.on_input_tick(MonoMs(1_201_000), 200, false);
        assert_eq!(t4.level, IdleLevel::Active);
    }
}
