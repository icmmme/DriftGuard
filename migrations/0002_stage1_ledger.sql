CREATE TABLE IF NOT EXISTS plan (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    keywords_json TEXT NOT NULL DEFAULT '[]',
    repos_json TEXT NOT NULL DEFAULT '[]',
    domains_json TEXT NOT NULL DEFAULT '[]',
    archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS todo (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    due_date TEXT,
    plan_id TEXT,
    completed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS block (
    block_key TEXT PRIMARY KEY,
    start_utc_ms INTEGER NOT NULL,
    end_utc_ms INTEGER NOT NULL,
    start_mono_ms INTEGER NOT NULL,
    end_mono_ms INTEGER NOT NULL,
    merge_reason TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auto_attribution (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    block_key TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    status TEXT NOT NULL,
    source TEXT NOT NULL,
    confidence REAL NOT NULL,
    evidence TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auto_attribution_block_key ON auto_attribution (block_key);

CREATE TABLE IF NOT EXISTS user_correction (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    block_key TEXT NOT NULL,
    plan_id TEXT,
    created_utc_ms INTEGER NOT NULL,
    note TEXT
);

CREATE INDEX IF NOT EXISTS idx_user_correction_block_key ON user_correction (block_key);

CREATE TABLE IF NOT EXISTS rule_cache (
    feature_key TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL,
    source TEXT NOT NULL,
    hit_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    updated_utc_ms INTEGER NOT NULL
);
