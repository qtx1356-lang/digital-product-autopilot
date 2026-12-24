-- Aggregate first-party marketplace funnel events by listing and campaign.
-- No cookies, raw IP addresses, email addresses or visitor-level identifiers are stored.
CREATE TABLE IF NOT EXISTS af_marketplace_attribution_daily (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES af_listings(id) ON DELETE CASCADE,
  event_date TEXT NOT NULL CHECK(length(event_date)=10),
  source TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  page_views INTEGER NOT NULL DEFAULT 0 CHECK(page_views >= 0),
  demo_starts INTEGER NOT NULL DEFAULT 0 CHECK(demo_starts >= 0),
  demo_completions INTEGER NOT NULL DEFAULT 0 CHECK(demo_completions >= 0),
  launch_interests INTEGER NOT NULL DEFAULT 0 CHECK(launch_interests >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(listing_id,event_date,source,medium,campaign,content)
);
CREATE INDEX IF NOT EXISTS idx_af_marketplace_attribution_date
  ON af_marketplace_attribution_daily(event_date DESC,listing_id);
