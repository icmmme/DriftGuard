use chrono::{Days, Local, NaiveDate, TimeZone};
use dg_core::{
    apply_user_corrections, build_blocks_and_attributions, BlockConfig, BuiltBlock, MonoMs, Plan,
    RuleCache, RulesConfig, Segment, Todo, UserCorrection, UtcMs,
};
use dg_storage::Storage;
use std::collections::BTreeMap;

pub fn midnight(date: NaiveDate) -> Result<UtcMs, String> {
    // In some time zones a forward transition skips local midnight.
    let start = date.and_hms_opt(0, 0, 0).ok_or("invalid date")?;
    for minutes in 0..=1440 {
        if let Some(t) = Local
            .from_local_datetime(&(start + chrono::Duration::minutes(minutes)))
            .earliest()
        {
            return Ok(UtcMs(t.timestamp_millis()));
        }
    }
    Err("no local day boundary".into())
}

#[derive(Default)]
pub struct Day {
    pub segments: Vec<Segment>,
    legacy_keys: BTreeMap<String, String>,
}

impl Day {
    fn push(&mut self, seg: &Segment, start: i64, end: i64) {
        let mut part = seg.clone();
        let wall = i128::from(seg.end_utc_ms.0) - i128::from(seg.start_utc_ms.0);
        // Use cumulative boundaries so rounding never loses a millisecond at midnight.
        let mono = |at: i64| {
            let offset = (i128::from(at) - i128::from(seg.start_utc_ms.0))
                * i128::from(seg.duration_ms())
                / wall;
            MonoMs(seg.start_mono_ms.0 + offset as u64)
        };
        part.start_utc_ms = UtcMs(start);
        part.end_utc_ms = UtcMs(end);
        part.start_mono_ms = mono(start);
        part.end_mono_ms = mono(end);
        if start != seg.start_utc_ms.0 {
            self.legacy_keys.insert(
                format!("{start}:{}", part.start_mono_ms.0),
                format!("{}:{}", seg.start_utc_ms.0, seg.start_mono_ms.0),
            );
        }
        self.segments.push(part);
    }
}

pub fn split_days(
    segments: &[Segment],
    start: i64,
    end: i64,
) -> Result<BTreeMap<NaiveDate, Day>, String> {
    let mut days = BTreeMap::<NaiveDate, Day>::new();
    let mut cached = None;
    for seg in segments {
        let mut at = start.max(seg.start_utc_ms.0);
        let stop = end.min(seg.end_utc_ms.0);
        while at < stop {
            let date = Local
                .timestamp_millis_opt(at)
                .single()
                .ok_or("invalid segment date")?
                .date_naive();
            let boundary = match cached {
                Some((d, b)) if d == date => b,
                _ => midnight(date.checked_add_days(Days::new(1)).ok_or("date overflow")?)?.0,
            };
            cached = Some((date, boundary));
            let next = stop.min(boundary);
            days.entry(date).or_default().push(seg, at, next);
            at = next;
        }
    }
    Ok(days)
}

pub struct AttributionInputs<'a> {
    pub plans: &'a [Plan],
    pub todos: &'a [Todo],
    pub cache: &'a RuleCache,
    pub rules: &'a RulesConfig,
    pub corrections: &'a [UserCorrection],
}
impl AttributionInputs<'_> {
    pub fn settle(&self, day: &Day) -> Vec<BuiltBlock> {
        let blocks = build_blocks_and_attributions(
            &day.segments,
            self.plans,
            self.todos,
            self.cache,
            self.rules,
            &BlockConfig::default(),
        );
        if day.legacy_keys.is_empty() {
            return apply_user_corrections(&blocks, self.corrections);
        }
        let mut corrections = self.corrections.to_vec();
        for (new, old) in &day.legacy_keys {
            if !self.corrections.iter().any(|c| &c.block_key == new) {
                corrections.extend(
                    self.corrections
                        .iter()
                        .filter(|c| &c.block_key == old)
                        .cloned()
                        .map(|mut c| {
                            c.block_key = new.clone();
                            c
                        }),
                );
            }
        }
        apply_user_corrections(&blocks, &corrections)
    }
}

#[derive(Default)]
pub struct History {
    signature: Option<(i64, (i64, i64), String)>,
    pub totals: BTreeMap<String, u64>,
    pub days: BTreeMap<NaiveDate, (u64, BTreeMap<String, u64>)>,
}

impl History {
    pub fn refresh(
        &mut self,
        db: &Storage,
        before: UtcMs,
        inputs: &AttributionInputs<'_>,
    ) -> Result<(), String> {
        let version = db.history_revision(before).map_err(|e| e.to_string())?;
        let context = serde_json::to_string(&(
            inputs.plans,
            inputs.todos,
            inputs.cache,
            inputs.corrections,
            inputs.rules,
        ))
        .map_err(|e| e.to_string())?;
        let signature = (before.0, version, context);
        if self.signature.as_ref() == Some(&signature) {
            return Ok(());
        }
        let segments = db
            .query_segments_between(UtcMs(i64::MIN), before)
            .map_err(|e| e.to_string())?;
        let days = split_days(&segments, i64::MIN, before.0)?;
        self.days.clear();
        self.totals.clear();
        for (date, day) in days {
            let mut total = 0;
            let mut plans = BTreeMap::new();
            for block in inputs.settle(&day) {
                if block.block.merge_reason == "idle_block" {
                    continue;
                }
                total += block.duration_ms();
                for a in block.attributions {
                    if inputs.plans.iter().any(|p| p.id == a.plan_id) {
                        *self.totals.entry(a.plan_id.clone()).or_default() += a.duration_ms;
                        *plans.entry(a.plan_id).or_default() += a.duration_ms;
                    }
                }
            }
            self.days.insert(date, (total, plans));
        }
        self.signature = Some(signature);
        Ok(())
    }
}
