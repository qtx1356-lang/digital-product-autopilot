CREATE TABLE IF NOT EXISTS ga4_daily_traffic(
 snapshot_date TEXT NOT NULL,
 report_date TEXT NOT NULL,
 page_views INTEGER NOT NULL DEFAULT 0,
 sessions INTEGER NOT NULL DEFAULT 0,
 users INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(snapshot_date,report_date)
);
CREATE INDEX IF NOT EXISTS ga4_traffic_date ON ga4_daily_traffic(report_date,snapshot_date);
