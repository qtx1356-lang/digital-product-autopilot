-- Rate-limit public AI Agent Factory demos without storing raw IP addresses or prompts.
CREATE TABLE IF NOT EXISTS af_public_demo_usage (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES af_listings(id) ON DELETE CASCADE,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_af_public_demo_usage_ip_time
  ON af_public_demo_usage(ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_public_demo_usage_listing_time
  ON af_public_demo_usage(listing_id, created_at DESC);
