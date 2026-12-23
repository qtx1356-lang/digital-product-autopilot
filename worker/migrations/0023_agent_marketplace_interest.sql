-- One explicit, single-product launch notice request; no general marketing consent.
CREATE TABLE IF NOT EXISTS af_marketplace_interest (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES af_listings(id),
  agent_id TEXT NOT NULL REFERENCES af_agents(id),
  email TEXT NOT NULL CHECK(length(email) BETWEEN 3 AND 254),
  email_normalized TEXT NOT NULL CHECK(length(email_normalized) BETWEEN 3 AND 254),
  ip_hash TEXT NOT NULL CHECK(length(ip_hash)=64),
  consent_scope TEXT NOT NULL CHECK(consent_scope='single_product_launch_notice'),
  consented_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','notified','unsubscribed')),
  notified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(agent_id,email_normalized)
);
CREATE INDEX IF NOT EXISTS idx_af_marketplace_interest_ip_created
  ON af_marketplace_interest(ip_hash,created_at);
CREATE INDEX IF NOT EXISTS idx_af_marketplace_interest_status
  ON af_marketplace_interest(status,created_at);
