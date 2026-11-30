use super::*;
use dg_core::{MonoMs, Redacted, Segment, SideEffect, UtcMs};
use std::sync::atomic::AtomicUsize;

const MIN: u64 = 60_000;
struct Fixture {
    state: DesktopState,
    dir: PathBuf,
    date: NaiveDate,
}
impl Fixture {
    fn new() -> Self {
        static SEQ: AtomicUsize = AtomicUsize::new(0);
        let dir = std::env::temp_dir().join(format!(
            "dg-test-{}-{}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir(&dir).unwrap();
        let settings = PrivacySettingsDto::default();
        let (blacklist, _) = tokio::sync::watch::channel(settings.blacklist());
        let state = DesktopState {
            db_path: dir.join("test.db"),
            settings_path: dir.join("settings.json"),
            pos_path: dir.join("position.json"),
            rules: RulesConfig::from_toml_str(DEFAULT_RULES_TOML).unwrap(),
            settings: Mutex::new(settings),
            blacklist,
            history: Mutex::default(),
            user_wants_visible: Arc::new(AtomicBool::new(false)),
            hidden_by_fullscreen: Arc::new(AtomicBool::new(false)),
            dock_mode: Mutex::new(String::new()),
        };
        Self {
            state,
            dir,
            date: NaiveDate::from_ymd_opt(2026, 11, 30).unwrap(),
        }
    }
    fn segment(&self, lo: i64, hi: i64, title: &str, idle: bool) -> String {
        let midnight = ledger_days::midnight(self.date).unwrap().0;
        let utc = |m| UtcMs(midnight + m * MIN as i64);
        let mono = |m: i64| MonoMs((3000 + m) as u64 * MIN);
        let seg = Segment {
            start_utc_ms: utc(lo),
            end_utc_ms: utc(hi),
            start_mono_ms: mono(lo),
            end_mono_ms: mono(hi),
            process_name: Some("fixture.exe".into()),
            title: Some(Redacted::new(title.into())),
            category: "未识别".into(),
            rule_id: None,
            is_idle: idle,
            is_blacklisted: false,
        };
        self.state
            .open_storage()
            .unwrap()
            .insert_segment(&seg)
            .unwrap();
        format!("{}:{}", seg.start_utc_ms.0, seg.start_mono_ms.0)
    }
    fn snapshot(&self) -> AppSnapshotDto {
        snapshot_for_date(&self.state, self.date).unwrap()
    }
    fn plan(&self, id: &str) {
        self.state
            .open_storage()
            .unwrap()
            .upsert_plan(&Plan {
                id: id.into(),
                name: id.into(),
                description: String::new(),
                keywords: vec![],
                repos: vec![],
                domains: vec![],
                archived: false,
            })
            .unwrap();
    }
    fn correct(&self, keys: &[String], plan: &str, t: i64) {
        self.state
            .open_storage()
            .unwrap()
            .correct_blocks(keys, plan, UtcMs(t))
            .unwrap();
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

#[test]
fn midnight_legacy_correction_and_lifetime_agree_with_heatmap() {
    let f = Fixture::new();
    f.plan("QA");
    f.plan("Other");
    let old = f.segment(-5, 5, "shared", false);
    let yesterday = f.segment(-90, -60, "earlier", false);
    f.segment(6, 9, "idle", true);
    f.correct(&[old, yesterday.clone()], "QA", 1);
    let snap = f.snapshot();
    let plan = snap.plans.iter().find(|p| p.id == "QA").unwrap();
    assert_eq!(
        (snap.summary.total_ms, snap.summary.possible_idle_ms),
        (5 * MIN, 3 * MIN)
    );
    assert_eq!((plan.today_ms, plan.total_ms), (5 * MIN, 40 * MIN));
    assert_eq!(snap.activities[0].duration_ms, 5 * MIN);
    assert_eq!(snap.heatmap[166].total_ms, 35 * MIN);
    assert_eq!(snap.heatmap[166].by_plan["QA"], 35 * MIN);
    f.correct(&[yesterday], "Other", 2);
    let updated = f.snapshot();
    assert_eq!(
        updated
            .plans
            .iter()
            .find(|p| p.id == "QA")
            .unwrap()
            .total_ms,
        10 * MIN
    );
    assert_eq!(updated.heatmap[166].by_plan["Other"], 30 * MIN);
}

#[test]
fn activity_ids_survive_refresh_and_batch_correction_moves_the_entire_group() {
    let f = Fixture::new();
    f.plan("QA");
    f.segment(1, 11, "same", false);
    f.segment(20, 30, "same", false);
    let s = f.snapshot();
    let a = &s.activities[0];
    assert_eq!(a.duration_ms, 20 * MIN);
    assert_eq!(a.block_keys.len(), 2);
    f.segment(40, 65, "different", false);
    let again = f.snapshot();
    assert_eq!(
        again
            .activities
            .iter()
            .find(|r| r.detail == "same")
            .unwrap()
            .id,
        a.id
    );
    f.correct(&a.block_keys, "QA", 2);
    let after = f.snapshot();
    assert_eq!(after.plans[0].today_ms, 20 * MIN);
    assert_eq!(after.summary.total_ms, 45 * MIN);
    assert_eq!(
        after.summary.by_category.values().sum::<u64>(),
        after.summary.total_ms
    );
    assert_eq!(
        after
            .activities
            .iter()
            .find(|r| r.detail == "same")
            .unwrap()
            .block_keys,
        a.block_keys
    );
}

#[test]
fn custom_blacklist_is_persisted_published_and_scrubs_the_open_segment() {
    let f = Fixture::new();
    let mut updates = f.state.blacklist.subscribe();
    let mut engine = CoreEngine::new(f.state.rules.clone());
    let signal = |n| SystemSignal::ForegroundChanged {
        utc_ms: UtcMs(n),
        mono_ms: MonoMs(n as u64),
        process_name: Some("fixture.exe".into()),
        title: Redacted::new("privacy-CANARY".into()),
        metadata_json: Some(Redacted::new("private hint".into())),
    };
    engine.handle_signal(signal(1));
    update_privacy_settings(
        &f.state,
        serde_json::from_value(serde_json::json!({"blacklist_keywords":["CANARY"]})).unwrap(),
    )
    .unwrap();
    assert!(updates.has_changed().unwrap());
    let settings = updates.borrow_and_update().clone();
    assert_eq!(
        load_settings_file(&f.state.settings_path).blacklist(),
        settings
    );
    engine.update_blacklist(settings);
    let mut events = engine.handle_signal(signal(2));
    events.extend(engine.handle_signal(SystemSignal::Shutdown {
        utc_ms: UtcMs(5),
        mono_ms: MonoMs(5),
    }));
    assert!(events.iter().any(|e|matches!(e,SideEffect::PersistSegment(s) if s.is_blacklisted && s.title.is_none() && s.process_name.is_none())));
    for e in events {
        if let SideEffect::PersistRawEvent(e) = e {
            assert!(e.title.is_none() && e.process_name.is_none() && e.metadata_json.is_none());
        }
    }
}
