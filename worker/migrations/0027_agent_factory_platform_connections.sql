-- Stores only non-secret account metadata and verified OAuth scope summaries.
-- OAuth access/refresh tokens must be encrypted separately before any provider flow is enabled.
CREATE TABLE IF NOT EXISTS af_platform_connections (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL UNIQUE CHECK(provider IN ('linkedin','youtube','reddit','quora','email','seo')),
  status TEXT NOT NULL CHECK(status IN ('connected','expired','revoked','action_required')),
  account_label TEXT NOT NULL DEFAULT '',
  provider_account_id TEXT,
  granted_scopes_json TEXT NOT NULL DEFAULT '[]',
  connected_at TEXT,
  expires_at TEXT,
  last_verified_at TEXT,
  disconnected_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
