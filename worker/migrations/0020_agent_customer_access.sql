-- Customer credentials are scoped to one tenant, one agent and one immutable release.
-- Only token hashes are persisted; plaintext tokens are returned once at issuance.
CREATE TABLE IF NOT EXISTS af_customer_access_credentials (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  agent_id TEXT NOT NULL REFERENCES af_agents(id),
  agent_version_id TEXT NOT NULL REFERENCES af_agent_versions(id),
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 80),
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  max_runs INTEGER NOT NULL DEFAULT 1000 CHECK(max_runs BETWEEN 1 AND 10000),
  runs_used INTEGER NOT NULL DEFAULT 0 CHECK(runs_used >= 0 AND runs_used <= max_runs),
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_af_customer_credentials_tenant
  ON af_customer_access_credentials(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_af_customer_credentials_agent_version
  ON af_customer_access_credentials(agent_id, agent_version_id, status);
