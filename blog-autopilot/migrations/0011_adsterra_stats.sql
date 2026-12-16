CREATE TABLE IF NOT EXISTS adsterra_daily_stats(
 snapshot_date TEXT NOT NULL,
 report_date TEXT NOT NULL,
 impressions INTEGER NOT NULL DEFAULT 0,
 clicks INTEGER NOT NULL DEFAULT 0,
 ctr REAL NOT NULL DEFAULT 0,
 cpm REAL NOT NULL DEFAULT 0,
 revenue REAL NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(snapshot_date,report_date)
);
CREATE INDEX IF NOT EXISTS adsterra_stats_date ON adsterra_daily_stats(report_date,snapshot_date);
