CREATE TABLE IF NOT EXISTS outbound_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    utc_ms INTEGER NOT NULL,
    model TEXT NOT NULL,
    mode TEXT NOT NULL,
    tokens INTEGER NOT NULL DEFAULT 0,
    redacted_payload TEXT NOT NULL,
    result_summary TEXT NOT NULL,
    ok INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_outbound_log_utc_ms ON outbound_log (utc_ms);

CREATE TABLE IF NOT EXISTS daily_budget (
    date TEXT PRIMARY KEY,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    screenshots_used INTEGER NOT NULL DEFAULT 0
);
