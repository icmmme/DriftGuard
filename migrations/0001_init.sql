CREATE TABLE IF NOT EXISTS raw_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    utc_ms INTEGER NOT NULL,
    mono_ms INTEGER NOT NULL,
    kind TEXT NOT NULL,
    process_name TEXT,
    title TEXT,
    metadata_json TEXT,
    is_blacklisted INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_raw_event_utc_ms ON raw_event (utc_ms);

CREATE TABLE IF NOT EXISTS segment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    start_utc_ms INTEGER NOT NULL,
    end_utc_ms INTEGER NOT NULL,
    start_mono_ms INTEGER NOT NULL,
    end_mono_ms INTEGER NOT NULL,
    process_name TEXT,
    title TEXT,
    category TEXT NOT NULL,
    rule_id TEXT,
    is_blacklisted INTEGER NOT NULL DEFAULT 0,
    is_idle INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_segment_start_utc_ms ON segment (start_utc_ms);
CREATE INDEX IF NOT EXISTS idx_segment_end_utc_ms ON segment (end_utc_ms);
