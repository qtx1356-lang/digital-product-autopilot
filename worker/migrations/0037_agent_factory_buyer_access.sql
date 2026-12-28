-- Buyer access is isolated per order and only stores one-way token/email digests.
CREATE TABLE IF NOT EXISTS af_order_access_challenges (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES af_orders(id) ON DELETE CASCADE,
  email_scope_hash TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  consumed_session_id TEXT,
  invalidated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_af_order_access_challenges_order_created
  ON af_order_access_challenges(order_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_order_access_challenges_expiry
  ON af_order_access_challenges(expires_at);

CREATE TABLE IF NOT EXISTS af_order_buyer_sessions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES af_orders(id) ON DELETE CASCADE,
  email_scope_hash TEXT NOT NULL,
  session_token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_af_order_buyer_sessions_order_expiry
  ON af_order_buyer_sessions(order_id,expires_at);

CREATE TABLE IF NOT EXISTS af_order_access_rate_limits (
  scope_hash TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts >= 0),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_af_order_access_rate_limits_updated
  ON af_order_access_rate_limits(updated_at);
