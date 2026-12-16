CREATE TABLE IF NOT EXISTS search_console_snapshots(
 snapshot_date TEXT NOT NULL,
 period_start TEXT NOT NULL,
 period_end TEXT NOT NULL,
 query_text TEXT NOT NULL,
 page_url TEXT NOT NULL DEFAULT '',
 clicks REAL NOT NULL DEFAULT 0,
 impressions REAL NOT NULL DEFAULT 0,
 ctr REAL NOT NULL DEFAULT 0,
 position REAL NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(snapshot_date,query_text,page_url)
);
CREATE INDEX IF NOT EXISTS gsc_query_snapshot ON search_console_snapshots(snapshot_date,impressions DESC);
CREATE INDEX IF NOT EXISTS gsc_page_snapshot ON search_console_snapshots(snapshot_date,page_url,clicks DESC);
