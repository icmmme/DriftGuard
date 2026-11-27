use chrono::{DateTime, FixedOffset, NaiveDate, TimeZone};
use serde::{Deserialize, Serialize};

/// Wall-clock UTC timestamp in milliseconds since Unix epoch.
/// Used for display and local-date grouping, never for duration arithmetic.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(transparent)]
pub struct UtcMs(pub i64);

/// Monotonic clock timestamp in milliseconds.
/// Used exclusively for duration calculation so system clock changes cannot yield negative durations.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(transparent)]
pub struct MonoMs(pub u64);

impl UtcMs {
    #[must_use]
    pub const fn new(ms: i64) -> Self {
        Self(ms)
    }

    #[must_use]
    pub const fn as_i64(self) -> i64 {
        self.0
    }

    /// Convert this UTC millisecond timestamp into a local `NaiveDate` for the given offset.
    #[must_use]
    pub fn local_date(self, local_offset_secs: i32) -> Option<NaiveDate> {
        let offset = FixedOffset::east_opt(local_offset_secs)?;
        let dt = DateTime::from_timestamp_millis(self.0)?;
        Some(dt.with_timezone(&offset).date_naive())
    }

    /// Compute the UTC millisecond boundaries `[start_utc_ms, end_utc_ms)` for a local `NaiveDate`.
    #[must_use]
    pub fn local_day_bounds(date: NaiveDate, local_offset_secs: i32) -> Option<(Self, Self)> {
        let offset = FixedOffset::east_opt(local_offset_secs)?;
        let start_naive = date.and_hms_opt(0, 0, 0)?;
        let start_local = offset.from_local_datetime(&start_naive).single()?;
        let start_ms = start_local.timestamp_millis();
        let next_date = date.succ_opt()?;
        let end_naive = next_date.and_hms_opt(0, 0, 0)?;
        let end_local = offset.from_local_datetime(&end_naive).single()?;
        let end_ms = end_local.timestamp_millis();
        Some((Self(start_ms), Self(end_ms)))
    }
}

impl MonoMs {
    #[must_use]
    pub const fn new(ms: u64) -> Self {
        Self(ms)
    }

    #[must_use]
    pub const fn as_u64(self) -> u64 {
        self.0
    }

    /// Calculate duration in milliseconds using saturating subtraction.
    #[must_use]
    pub const fn saturating_duration_ms(start: Self, end: Self) -> u64 {
        end.0.saturating_sub(start.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saturating_duration_never_underflows() {
        assert_eq!(
            MonoMs::saturating_duration_ms(MonoMs(500), MonoMs(1250)),
            750
        );
        assert_eq!(MonoMs::saturating_duration_ms(MonoMs(1000), MonoMs(500)), 0);
    }

    #[test]
    fn local_day_bounds_respects_timezone_offset() {
        let date = NaiveDate::from_ymd_opt(2026, 11, 27).unwrap();
        // UTC+8 = 28800 seconds
        let (start, end) = UtcMs::local_day_bounds(date, 8 * 3600).unwrap();
        assert_eq!(end.as_i64() - start.as_i64(), 86_400_000);
        assert_eq!(start.local_date(8 * 3600), Some(date));
        // 1ms before local midnight belongs to previous day
        assert_eq!(
            UtcMs(start.as_i64() - 1).local_date(8 * 3600),
            date.pred_opt()
        );
    }
}
