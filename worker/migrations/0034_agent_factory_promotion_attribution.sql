-- Link aggregate first-party marketplace events to one approved promotion campaign.
-- No visitor identifiers, cookies, raw IPs or personal data are stored.
CREATE TABLE IF NOT EXISTS af_promotion_attribution_daily (
  id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL REFERENCES af_promotion_queue(id) ON DELETE CASCADE,
  listing_id TEXT NOT NULL REFERENCES af_listings(id) ON DELETE CASCADE,
  event_date TEXT NOT NULL CHECK(length(event_date)=10),
  source TEXT NOT NULL,
  medium TEXT NOT NULL,
  page_views INTEGER NOT NULL DEFAULT 0 CHECK(page_views >= 0),
  demo_starts INTEGER NOT NULL DEFAULT 0 CHECK(demo_starts >= 0),
  demo_completions INTEGER NOT NULL DEFAULT 0 CHECK(demo_completions >= 0),
  launch_interests INTEGER NOT NULL DEFAULT 0 CHECK(launch_interests >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(queue_id,event_date,source,medium)
);
CREATE INDEX IF NOT EXISTS idx_af_promotion_attribution_queue_date
  ON af_promotion_attribution_daily(queue_id,event_date DESC);
CREATE INDEX IF NOT EXISTS idx_af_promotion_attribution_listing_date
  ON af_promotion_attribution_daily(listing_id,event_date DESC);
