-- One-time OAuth state plus encrypted token bundle fields.
-- Encryption key remains a Worker secret; D1 never stores plaintext access/refresh tokens.
CREATE TABLE IF NOT EXISTS af_oauth_states (
  state_hash TEXT PRIMARY KEY CHECK(length(state_hash)=64),
  provider TEXT NOT NULL CHECK(provider IN ('linkedin','youtube')),
  redirect_uri TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_af_oauth_states_expiry ON af_oauth_states(expires_at);
ALTER TABLE af_platform_connections ADD COLUMN token_bundle_ciphertext TEXT;
ALTER TABLE af_platform_connections ADD COLUMN token_iv TEXT;
ALTER TABLE af_platform_connections ADD COLUMN key_version INTEGER;
