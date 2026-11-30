//! SQLite persistence layer for DriftGuard (Stage 0/1A plain SQLite with WAL).

#![forbid(unsafe_code)]

use dg_core::{
    AttributionSource, MonoMs, Plan, RawEvent, RawEventKind, Redacted, RuleCache, RuleCacheEntry,
    RuleCacheStatus, Segment, UserCorrection, UtcMs,
};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;
use thiserror::Error;
use tracing::debug;

const MIGRATIONS: &[(&str, &str)] = &[
    (
        "0001_init",
        include_str!("../../../migrations/0001_init.sql"),
    ),
    (
        "0002_stage1_ledger",
        include_str!("../../../migrations/0002_stage1_ledger.sql"),
    ),
    (
        "0003_stage3_outbound_and_budget",
        include_str!("../../../migrations/0003_stage3_outbound_and_budget.sql"),
    ),
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TodoRow {
    pub id: String,
    pub title: String,
    pub due_date: Option<String>,
    pub plan_id: Option<String>,
    pub completed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutboundLogRow {
    pub id: i64,
    pub utc_ms: UtcMs,
    pub model: String,
    pub mode: String,
    pub tokens: u64,
    pub redacted_payload: String,
    pub result_summary: String,
    pub ok: bool,
}

#[derive(Debug, Clone, Copy)]
pub struct NewOutboundLog<'a> {
    pub utc_ms: UtcMs,
    pub model: &'a str,
    pub mode: &'a str,
    pub tokens: u64,
    pub redacted_payload: &'a str,
    pub result_summary: &'a str,
    pub ok: bool,
}

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("sqlite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("json serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("corrupted database value: {0}")]
    InvalidData(String),
}

pub struct Storage {
    conn: Connection,
}

impl Storage {
    pub fn read_transaction(&self) -> Result<rusqlite::Transaction<'_>, StorageError> {
        Ok(self.conn.unchecked_transaction()?)
    }

    /// Stored segments are immutable; inserts and retention deletes change this pair.
    pub fn history_revision(&self, before: UtcMs) -> Result<(i64, i64), StorageError> {
        Ok(self.conn.query_row(
            "SELECT count(*), coalesce(max(id),0) FROM segment WHERE start_utc_ms < ?1",
            [before.0],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?)
    }

    pub fn correct_blocks(
        &mut self,
        keys: &[String],
        plan: &str,
        at: UtcMs,
    ) -> Result<(), StorageError> {
        let tx = self.conn.transaction()?;
        for key in keys {
            tx.execute(
                "INSERT INTO user_correction (block_key,plan_id,created_utc_ms) VALUES (?1,?2,?3)",
                params![key, plan, at.0],
            )?;
        }
        tx.commit()?;
        Ok(())
    }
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

        for &(version, sql) in MIGRATIONS {
            let applied: i64 = self.conn.query_row(
                "SELECT COUNT(*) FROM schema_migrations WHERE version = ?1",
                params![version],
                |row| row.get(0),
            )?;

            if applied == 0 {
                self.conn.execute_batch(sql)?;
                self.conn.execute(
                    "INSERT INTO schema_migrations (version, applied_at_ms) VALUES (?1, strftime('%s','now') * 1000)",
                    params![version],
                )?;
                debug!(version, "applied migration");
            }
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

    pub fn query_raw_events_between(
        &self,
        range_start: UtcMs,
        range_end: UtcMs,
    ) -> Result<Vec<RawEvent>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT utc_ms, mono_ms, kind, process_name, title, metadata_json, is_blacklisted
             FROM raw_event
             WHERE utc_ms >= ?1 AND utc_ms < ?2
             ORDER BY id ASC",
        )?;

        let rows = stmt.query_map(params![range_start.as_i64(), range_end.as_i64()], |row| {
            let utc_ms = UtcMs::new(row.get(0)?);
            let mono_raw: i64 = row.get(1)?;
            let kind_str: String = row.get(2)?;
            let process_name: Option<String> = row.get(3)?;
            let title_raw: Option<String> = row.get(4)?;
            let meta_raw: Option<String> = row.get(5)?;
            let is_blacklisted: i32 = row.get(6)?;

            Ok((
                utc_ms,
                mono_raw,
                kind_str,
                process_name,
                title_raw,
                meta_raw,
                is_blacklisted,
            ))
        })?;

        let mut out = Vec::new();
        for item in rows {
            let (utc_ms, mono_raw, kind_str, process_name, title_raw, meta_raw, is_blacklisted) =
                item?;
            let kind = RawEventKind::from_db_str(&kind_str).ok_or_else(|| {
                StorageError::InvalidData(format!("unknown raw_event kind '{kind_str}'"))
            })?;
            out.push(RawEvent {
                utc_ms,
                mono_ms: MonoMs::new(u64::try_from(mono_raw).unwrap_or(0)),
                kind,
                process_name,
                title: title_raw.map(Redacted::new),
                metadata_json: meta_raw.map(Redacted::new),
                is_blacklisted: is_blacklisted != 0,
            });
        }
        Ok(out)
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

    pub fn upsert_plan(&self, plan: &Plan) -> Result<(), StorageError> {
        let keywords_json = serde_json::to_string(&plan.keywords)?;
        let repos_json = serde_json::to_string(&plan.repos)?;
        let domains_json = serde_json::to_string(&plan.domains)?;
        self.conn.execute(
            "INSERT INTO plan (id, name, description, keywords_json, repos_json, domains_json, archived)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                description = excluded.description,
                keywords_json = excluded.keywords_json,
                repos_json = excluded.repos_json,
                domains_json = excluded.domains_json,
                archived = excluded.archived",
            params![
                plan.id,
                plan.name,
                plan.description,
                keywords_json,
                repos_json,
                domains_json,
                i32::from(plan.archived),
            ],
        )?;
        Ok(())
    }

    pub fn list_plans(&self, include_archived: bool) -> Result<Vec<Plan>, StorageError> {
        let sql = if include_archived {
            "SELECT id, name, description, keywords_json, repos_json, domains_json, archived FROM plan ORDER BY name ASC"
        } else {
            "SELECT id, name, description, keywords_json, repos_json, domains_json, archived FROM plan WHERE archived = 0 ORDER BY name ASC"
        };
        let mut stmt = self.conn.prepare(sql)?;
        let rows = stmt.query_map([], |row| {
            let id: String = row.get(0)?;
            let name: String = row.get(1)?;
            let description: String = row.get(2)?;
            let keywords_json: String = row.get(3)?;
            let repos_json: String = row.get(4)?;
            let domains_json: String = row.get(5)?;
            let archived: i32 = row.get(6)?;
            Ok((
                id,
                name,
                description,
                keywords_json,
                repos_json,
                domains_json,
                archived,
            ))
        })?;

        let mut out = Vec::new();
        for row in rows {
            let (id, name, description, keywords_json, repos_json, domains_json, archived) = row?;
            out.push(Plan {
                id,
                name,
                description,
                keywords: serde_json::from_str(&keywords_json)?,
                repos: serde_json::from_str(&repos_json)?,
                domains: serde_json::from_str(&domains_json)?,
                archived: archived != 0,
            });
        }
        Ok(out)
    }

    pub fn upsert_rule_cache(&self, entry: &RuleCacheEntry) -> Result<(), StorageError> {
        self.conn.execute(
            "INSERT INTO rule_cache (feature_key, plan_id, source, hit_count, status, updated_utc_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(feature_key) DO UPDATE SET
                plan_id = excluded.plan_id,
                source = excluded.source,
                hit_count = excluded.hit_count,
                status = excluded.status,
                updated_utc_ms = excluded.updated_utc_ms",
            params![
                entry.feature_key,
                entry.plan_id,
                entry.source.as_str(),
                i64::from(entry.hit_count),
                entry.status.as_str(),
                entry.updated_utc_ms.as_i64(),
            ],
        )?;
        Ok(())
    }

    pub fn load_rule_cache(&self) -> Result<RuleCache, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT feature_key, plan_id, source, hit_count, status, updated_utc_ms FROM rule_cache",
        )?;
        let rows = stmt.query_map([], |row| {
            let feature_key: String = row.get(0)?;
            let plan_id: String = row.get(1)?;
            let source_str: String = row.get(2)?;
            let hit_count: i64 = row.get(3)?;
            let status_str: String = row.get(4)?;
            let updated_utc_ms: i64 = row.get(5)?;
            Ok((
                feature_key,
                plan_id,
                source_str,
                hit_count,
                status_str,
                updated_utc_ms,
            ))
        })?;

        let mut entries = Vec::new();
        for row in rows {
            let (feature_key, plan_id, source_str, hit_count, status_str, updated_utc_ms) = row?;
            let source = AttributionSource::from_db_str(&source_str).ok_or_else(|| {
                StorageError::InvalidData(format!("unknown attribution source '{source_str}'"))
            })?;
            let status = RuleCacheStatus::from_db_str(&status_str).ok_or_else(|| {
                StorageError::InvalidData(format!("unknown rule_cache status '{status_str}'"))
            })?;
            entries.push(RuleCacheEntry {
                feature_key,
                plan_id,
                source,
                hit_count: u32::try_from(hit_count).unwrap_or(0),
                status,
                updated_utc_ms: UtcMs::new(updated_utc_ms),
            });
        }
        Ok(RuleCache::from_entries(entries))
    }

    pub fn insert_user_correction(&self, corr: &UserCorrection) -> Result<i64, StorageError> {
        self.conn.execute(
            "INSERT INTO user_correction (block_key, plan_id, created_utc_ms, note)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                corr.block_key,
                corr.plan_id.as_deref(),
                corr.created_utc_ms.as_i64(),
                corr.note.as_deref(),
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn list_user_corrections(&self) -> Result<Vec<UserCorrection>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT block_key, plan_id, created_utc_ms, note FROM user_correction ORDER BY id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(UserCorrection {
                block_key: row.get(0)?,
                plan_id: row.get(1)?,
                created_utc_ms: UtcMs::new(row.get(2)?),
                note: row.get(3)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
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

    pub fn append_outbound_log(&self, entry: &NewOutboundLog<'_>) -> Result<i64, StorageError> {
        self.conn.execute(
            "INSERT INTO outbound_log (utc_ms, model, mode, tokens, redacted_payload, result_summary, ok)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                entry.utc_ms.as_i64(),
                entry.model,
                entry.mode,
                i64::try_from(entry.tokens).unwrap_or(i64::MAX),
                entry.redacted_payload,
                entry.result_summary,
                i32::from(entry.ok),
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn query_outbound_logs_between(
        &self,
        range_start: UtcMs,
        range_end: UtcMs,
    ) -> Result<Vec<OutboundLogRow>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, utc_ms, model, mode, tokens, redacted_payload, result_summary, ok
             FROM outbound_log
             WHERE utc_ms >= ?1 AND utc_ms < ?2
             ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![range_start.as_i64(), range_end.as_i64()], |row| {
            let tokens_raw: i64 = row.get(4)?;
            let ok_raw: i32 = row.get(7)?;
            Ok(OutboundLogRow {
                id: row.get(0)?,
                utc_ms: UtcMs::new(row.get(1)?),
                model: row.get(2)?,
                mode: row.get(3)?,
                tokens: u64::try_from(tokens_raw).unwrap_or(0),
                redacted_payload: row.get(5)?,
                result_summary: row.get(6)?,
                ok: ok_raw != 0,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn add_daily_budget_usage(
        &self,
        date: &str,
        tokens_delta: u64,
        screenshots_delta: u32,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "INSERT INTO daily_budget (date, tokens_used, screenshots_used)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(date) DO UPDATE SET
                tokens_used = tokens_used + excluded.tokens_used,
                screenshots_used = screenshots_used + excluded.screenshots_used",
            params![
                date,
                i64::try_from(tokens_delta).unwrap_or(i64::MAX),
                i64::from(screenshots_delta),
            ],
        )?;
        Ok(())
    }

    pub fn get_daily_budget_usage(&self, date: &str) -> Result<(u64, u32), StorageError> {
        let mut stmt = self
            .conn
            .prepare("SELECT tokens_used, screenshots_used FROM daily_budget WHERE date = ?1")?;
        let mut rows = stmt.query(params![date])?;
        if let Some(row) = rows.next()? {
            let tokens_raw: i64 = row.get(0)?;
            let shots_raw: i64 = row.get(1)?;
            Ok((
                u64::try_from(tokens_raw).unwrap_or(0),
                u32::try_from(shots_raw).unwrap_or(0),
            ))
        } else {
            Ok((0, 0))
        }
    }

    pub fn upsert_todo(&self, todo: &TodoRow) -> Result<(), StorageError> {
        self.conn.execute(
            "INSERT INTO todo (id, title, due_date, plan_id, completed)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                due_date = excluded.due_date,
                plan_id = excluded.plan_id,
                completed = excluded.completed",
            params![
                todo.id,
                todo.title,
                todo.due_date.as_deref(),
                todo.plan_id.as_deref(),
                i32::from(todo.completed),
            ],
        )?;
        Ok(())
    }

    pub fn list_todos(&self) -> Result<Vec<TodoRow>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, due_date, plan_id, completed FROM todo ORDER BY completed ASC, rowid DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            let done: i32 = row.get(4)?;
            Ok(TodoRow {
                id: row.get(0)?,
                title: row.get(1)?,
                due_date: row.get(2)?,
                plan_id: row.get(3)?,
                completed: done != 0,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn toggle_todo(&self, todo_id: &str) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE todo SET completed = CASE WHEN completed = 0 THEN 1 ELSE 0 END WHERE id = ?1",
            params![todo_id],
        )?;
        Ok(())
    }

    pub fn blacklist_rule_cache_key(&self, feature_key: &str) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE rule_cache SET status = 'blacklisted' WHERE feature_key = ?1",
            params![feature_key],
        )?;
        Ok(())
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
    use dg_core::{
        apply_user_corrections, build_blocks_and_attributions, replay_raw_events, summarize_day,
        verify_ledger_invariants, BlockConfig, RulesConfig,
    };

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

    #[test]
    fn stage1_plan_rule_cache_correction_and_end_to_end_replay() {
        let storage = Storage::open_in_memory().unwrap();
        storage
            .upsert_plan(&Plan {
                id: "prod".to_string(),
                name: "个人产品".to_string(),
                description: "DriftGuard desktop ledger".to_string(),
                keywords: vec!["driftguard".to_string()],
                repos: vec!["Timanage".to_string()],
                domains: vec![],
                archived: false,
            })
            .unwrap();
        storage
            .upsert_plan(&Plan {
                id: "interview".to_string(),
                name: "面试准备".to_string(),
                description: "算法刷题".to_string(),
                keywords: vec!["leetcode".to_string()],
                repos: vec![],
                domains: vec!["leetcode.cn".to_string()],
                archived: false,
            })
            .unwrap();

        let mut cache = RuleCache::new();
        let entry = cache
            .record_observation(
                "domain_path:docs.rs/rusqlite",
                "prod",
                0.95,
                dg_core::AttributionSource::UserCorrection,
                UtcMs(500),
            )
            .unwrap()
            .clone();
        storage.upsert_rule_cache(&entry).unwrap();

        // Day bounds: 2026-11-28 UTC+8
        let date = chrono::NaiveDate::from_ymd_opt(2026, 11, 28).unwrap();
        let offset = 8 * 3600;
        let (day_start, _) = UtcMs::local_day_bounds(date, offset).unwrap();
        let t0 = day_start.as_i64() + 3_600_000;

        let raw_stream = vec![
            RawEvent {
                utc_ms: UtcMs(t0),
                mono_ms: MonoMs(10_000),
                kind: RawEventKind::ForegroundChanged,
                process_name: Some("code.exe".to_string()),
                title: Some(Redacted::new(
                    "block.rs - Timanage - Visual Studio Code".to_string(),
                )),
                metadata_json: None,
                is_blacklisted: false,
            },
            RawEvent {
                utc_ms: UtcMs(t0 + 600_000),
                mono_ms: MonoMs(610_000),
                kind: RawEventKind::ForegroundChanged,
                process_name: Some("keepassxc.exe".to_string()),
                title: None,
                metadata_json: None,
                is_blacklisted: true,
            },
            RawEvent {
                utc_ms: UtcMs(t0 + 720_000),
                mono_ms: MonoMs(730_000),
                kind: RawEventKind::SessionLocked,
                process_name: None,
                title: None,
                metadata_json: None,
                is_blacklisted: false,
            },
            RawEvent {
                utc_ms: UtcMs(t0 + 1_320_000),
                mono_ms: MonoMs(1_330_000),
                kind: RawEventKind::SessionUnlocked,
                process_name: None,
                title: None,
                metadata_json: None,
                is_blacklisted: false,
            },
            RawEvent {
                utc_ms: UtcMs(t0 + 1_320_000),
                mono_ms: MonoMs(1_330_000),
                kind: RawEventKind::ForegroundChanged,
                process_name: Some("chrome.exe".to_string()),
                title: Some(Redacted::new("LeetCode 刷题 - Google Chrome".to_string())),
                metadata_json: Some(Redacted::new(
                    r#"{"url":"https://leetcode.cn/problems/two-sum/"}"#.to_string(),
                )),
                is_blacklisted: false,
            },
            RawEvent {
                utc_ms: UtcMs(t0 + 1_920_000),
                mono_ms: MonoMs(1_930_000),
                kind: RawEventKind::Shutdown,
                process_name: None,
                title: None,
                metadata_json: None,
                is_blacklisted: false,
            },
        ];

        for ev in &raw_stream {
            storage.append_raw_event(ev).unwrap();
        }

        let loaded_events = storage
            .query_raw_events_between(UtcMs::new(t0 - 1), UtcMs::new(t0 + 5_000_000))
            .unwrap();
        let plans = storage.list_plans(false).unwrap();
        let loaded_cache = storage.load_rule_cache().unwrap();
        let rules =
            RulesConfig::from_toml_str(include_str!("../../../configs/rules.toml")).unwrap();

        let segs = replay_raw_events(&loaded_events, rules.clone());
        let blocks = build_blocks_and_attributions(
            &segs,
            &plans,
            &[],
            &loaded_cache,
            &rules,
            &BlockConfig::default(),
        );
        assert_eq!(blocks.len(), 3);
        assert!(verify_ledger_invariants(&segs, &blocks).is_ok());

        let corr = UserCorrection {
            block_key: blocks[2].block_key.clone(),
            plan_id: Some("prod".to_string()),
            created_utc_ms: UtcMs(t0 + 2_000_000),
            note: Some("researched algorithm for product".to_string()),
        };
        storage.insert_user_correction(&corr).unwrap();
        let corrs = storage.list_user_corrections().unwrap();
        let final_blocks = apply_user_corrections(&blocks, &corrs);
        assert_eq!(final_blocks[2].attributions[0].plan_id, "prod");
        assert!(verify_ledger_invariants(&segs, &final_blocks).is_ok());

        let summary = summarize_day(&segs, date, offset).unwrap();
        assert_eq!(summary.total_ms, 1_320_000);
        assert_eq!(summary.blacklisted_ms, 120_000);
    }

    #[test]
    fn stage3_outbound_log_and_daily_budget_roundtrip() {
        let storage = Storage::open_in_memory().unwrap();
        storage
            .append_outbound_log(&NewOutboundLog {
                utc_ms: UtcMs(5_000),
                model: "deepseek-chat",
                mode: "text",
                tokens: 1250,
                redacted_payload: "sanitized summary",
                result_summary: "prod (0.90)",
                ok: true,
            })
            .unwrap();
        let logs = storage
            .query_outbound_logs_between(UtcMs(0), UtcMs(10_000))
            .unwrap();
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].tokens, 1250);
        assert!(logs[0].ok);

        storage
            .add_daily_budget_usage("2026-11-28", 1250, 0)
            .unwrap();
        storage
            .add_daily_budget_usage("2026-11-28", 500, 1)
            .unwrap();
        let (toks, shots) = storage.get_daily_budget_usage("2026-11-28").unwrap();
        assert_eq!(toks, 1750);
        assert_eq!(shots, 1);
    }
}
