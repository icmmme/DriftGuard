//! SQLite persistence layer for DriftGuard (Stage 0 plain SQLite with WAL).

#![forbid(unsafe_code)]

use dg_core::{MonoMs, RawEvent, RawEventKind, Redacted, Segment, UtcMs};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;
use thiserror::Error;
use tracing::debug;

const MIGRATION_0001: &str = include_str!("../../../migrations/0001_init.sql");

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("sqlite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("json serialization error: {0}")]
    Json(#[from] serde_json::Error),
}

pub struct Storage {
    conn: Connection,
}

impl Storage {
    /// Open (or create) the SQLite database at `path`, configure WAL mode, and run migrations.
    pub fn open(path: &Path) -> Result<Self, StorageError> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
        let conn = Connection::open(path)?;
        let storage = Self { conn };
        storage.configure_and_migrate()?;
        Ok(storage)
    }

    /// Open an in-memory SQLite database (intended for unit/integration tests).
    pub fn open_in_memory() -> Result<Self, StorageError> {
        let conn = Connection::open_in_memory()?;
        let storage = Self { conn };
        storage.configure_and_migrate()?;
        Ok(storage)
    }

    fn configure_and_migrate(&self) -> Result<(), StorageError> {
        self.conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )?;

        self.conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                applied_at_ms INTEGER NOT NULL
            );",
        )?;

        let applied: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = ?1",
            params!["0001_init"],
            |row| row.get(0),
        )?;

        if applied == 0 {
            self.conn.execute_batch(MIGRATION_0001)?;
            self.conn.execute(
                "INSERT INTO schema_migrations (version, applied_at_ms) VALUES (?1, strftime('%s','now') * 1000)",
                params!["0001_init"],
            )?;
            debug!("applied migration 0001_init");
        }
        Ok(())
    }

    pub fn append_raw_event(&self, ev: &RawEvent) -> Result<i64, StorageError> {
        let title_str = ev.title.as_ref().map(|t| t.expose().as_str());
        let meta_str = ev.metadata_json.as_ref().map(|m| m.expose().as_str());
        self.conn.execute(
            "INSERT INTO raw_event (utc_ms, mono_ms, kind, process_name, title, metadata_json, is_blacklisted)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                ev.utc_ms.as_i64(),
                i64::try_from(ev.mono_ms.as_u64()).unwrap_or(i64::MAX),
                ev.kind.as_str(),
                ev.process_name.as_deref(),
                title_str,
                meta_str,
                i32::from(ev.is_blacklisted),
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn insert_segment(&self, seg: &Segment) -> Result<i64, StorageError> {
        let title_str = seg.title.as_ref().map(|t| t.expose().as_str());
        self.conn.execute(
            "INSERT INTO segment (
                start_utc_ms, end_utc_ms, start_mono_ms, end_mono_ms,
                process_name, title, category, rule_id, is_blacklisted, is_idle
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                seg.start_utc_ms.as_i64(),
                seg.end_utc_ms.as_i64(),
                i64::try_from(seg.start_mono_ms.as_u64()).unwrap_or(i64::MAX),
                i64::try_from(seg.end_mono_ms.as_u64()).unwrap_or(i64::MAX),
                seg.process_name.as_deref(),
                title_str,
                seg.category.as_str(),
                seg.rule_id.as_deref(),
                i32::from(seg.is_blacklisted),
                i32::from(seg.is_idle),
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// Query all segments whose `[start_utc_ms, end_utc_ms)` overlaps `[range_start, range_end)`.
    pub fn query_segments_between(
        &self,
        range_start: UtcMs,
        range_end: UtcMs,
    ) -> Result<Vec<Segment>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT start_utc_ms, end_utc_ms, start_mono_ms, end_mono_ms,
                    process_name, title, category, rule_id, is_blacklisted, is_idle
             FROM segment
             WHERE end_utc_ms > ?1 AND start_utc_ms < ?2
             ORDER BY start_utc_ms ASC",
        )?;

        let rows = stmt.query_map(params![range_start.as_i64(), range_end.as_i64()], |row| {
            let start_utc_ms = UtcMs::new(row.get(0)?);
            let end_utc_ms = UtcMs::new(row.get(1)?);
            let start_mono_raw: i64 = row.get(2)?;
            let end_mono_raw: i64 = row.get(3)?;
            let process_name: Option<String> = row.get(4)?;
            let title_raw: Option<String> = row.get(5)?;
            let category: String = row.get(6)?;
            let rule_id: Option<String> = row.get(7)?;
            let is_blacklisted: i32 = row.get(8)?;
            let is_idle: i32 = row.get(9)?;

            Ok(Segment {
                start_utc_ms,
                end_utc_ms,
                start_mono_ms: MonoMs::new(u64::try_from(start_mono_raw).unwrap_or(0)),
                end_mono_ms: MonoMs::new(u64::try_from(end_mono_raw).unwrap_or(0)),
                process_name,
                title: title_raw.map(Redacted::new),
                category,
                rule_id,
                is_blacklisted: is_blacklisted != 0,
                is_idle: is_idle != 0,
            })
        })?;

        let mut out = Vec::new();
        for item in rows {
            out.push(item?);
        }
        Ok(out)
    }

    /// Export all recorded segments as redacted JSONL (never writes plaintext titles)
    /// for offline replay and regression evaluation.
    pub fn export_redacted_jsonl(&self, out_path: &Path) -> Result<usize, StorageError> {
        if let Some(parent) = out_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
        let segments = self.query_segments_between(UtcMs::new(i64::MIN), UtcMs::new(i64::MAX))?;
        let file = File::create(out_path)?;
        let mut writer = BufWriter::new(file);
        let mut count = 0_usize;

        for seg in &segments {
            let (title_hash, title_len) = match &seg.title {
                Some(t) => (Some(fnv1a_hex(t.expose().as_bytes())), t.len()),
                None => (None, 0),
            };
            let record = RedactedSegmentRecord {
                start_utc_ms: seg.start_utc_ms.as_i64(),
                end_utc_ms: seg.end_utc_ms.as_i64(),
                duration_ms: seg.duration_ms(),
                process_name: seg.process_name.as_deref(),
                title_hash,
                title_len,
                category: &seg.category,
                rule_id: seg.rule_id.as_deref(),
                is_blacklisted: seg.is_blacklisted,
                is_idle: seg.is_idle,
            };
            serde_json::to_writer(&mut writer, &record)?;
            writer.write_all(b"\n")?;
            count = count.saturating_add(1);
        }
        writer.flush()?;
        Ok(count)
    }

    pub fn count_raw_events(&self) -> Result<i64, StorageError> {
        let c: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM raw_event", [], |r| r.get(0))?;
        Ok(c)
    }

    pub fn kind_roundtrip_check(kind: RawEventKind) -> &'static str {
        kind.as_str()
    }
}

#[derive(Serialize)]
struct RedactedSegmentRecord<'a> {
    start_utc_ms: i64,
    end_utc_ms: i64,
    duration_ms: u64,
    process_name: Option<&'a str>,
    title_hash: Option<String>,
    title_len: usize,
    category: &'a str,
    rule_id: Option<&'a str>,
    is_blacklisted: bool,
    is_idle: bool,
}

fn fnv1a_hex(bytes: &[u8]) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in bytes {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    format!("{hash:016x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_insert_query_and_redacted_export() {
        let storage = Storage::open_in_memory().unwrap();
        let ev = RawEvent {
            utc_ms: UtcMs(1_000),
            mono_ms: MonoMs(1_000),
            kind: RawEventKind::ForegroundChanged,
            process_name: Some("code.exe".to_string()),
            title: Some(Redacted::new("secret_file.rs".to_string())),
            metadata_json: None,
            is_blacklisted: false,
        };
        storage.append_raw_event(&ev).unwrap();
        assert_eq!(storage.count_raw_events().unwrap(), 1);

        let seg = Segment {
            start_utc_ms: UtcMs(1_000),
            end_utc_ms: UtcMs(61_000),
            start_mono_ms: MonoMs(1_000),
            end_mono_ms: MonoMs(61_000),
            process_name: Some("code.exe".to_string()),
            title: Some(Redacted::new("secret_file.rs".to_string())),
            category: "开发工具".to_string(),
            rule_id: Some("dev-editors".to_string()),
            is_blacklisted: false,
            is_idle: false,
        };
        storage.insert_segment(&seg).unwrap();

        let queried = storage
            .query_segments_between(UtcMs(0), UtcMs(100_000))
            .unwrap();
        assert_eq!(queried.len(), 1);
        assert_eq!(queried[0].duration_ms(), 60_000);

        let temp_out = std::env::temp_dir().join("dg_test_redacted_export.jsonl");
        let count = storage.export_redacted_jsonl(&temp_out).unwrap();
        assert_eq!(count, 1);
        let exported = fs::read_to_string(&temp_out).unwrap();
        let _ = fs::remove_file(&temp_out);
        assert!(!exported.contains("secret_file.rs"));
        assert!(exported.contains("code.exe"));
    }
}
