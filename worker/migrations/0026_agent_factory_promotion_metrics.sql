-- Cumulative promotion performance snapshots. Metrics are operator-entered or
-- imported from an authorized platform export; this table never scrapes platforms.
CREATE TABLE IF NOT EXISTS af_promotion_metrics (
  id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL REFERENCES af_promotion_queue(id) ON DELETE CASCADE,
  snapshot_date TEXT NOT NULL CHECK(length(snapshot_date)=10),
  impressions INTEGER NOT NULL DEFAULT 0 CHECK(impressions >= 0),
  clicks INTEGER NOT NULL DEFAULT 0 CHECK(clicks >= 0 AND clicks <= impressions),
  leads INTEGER NOT NULL DEFAULT 0 CHECK(leads >= 0 AND leads <= clicks),
  conversions INTEGER NOT NULL DEFAULT 0 CHECK(conversions >= 0 AND conversions <= leads),
  spend_minor INTEGER NOT NULL DEFAULT 0 CHECK(spend_minor >= 0),
  source TEXT NOT NULL CHECK(source IN ('manual','platform_export')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(queue_id,snapshot_date)
);
CREATE INDEX IF NOT EXISTS idx_af_promotion_metrics_queue_date
  ON af_promotion_metrics(queue_id,snapshot_date DESC);
