CREATE TABLE IF NOT EXISTS daily_plan_totals (
    date_iso TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    PRIMARY KEY (date_iso, plan_id)
);
