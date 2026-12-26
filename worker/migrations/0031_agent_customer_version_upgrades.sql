-- Customer-initiated upgrades preserve credential identity, quota and execution history.
CREATE TABLE IF NOT EXISTS af_customer_version_upgrades (
  id TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL REFERENCES af_customer_access_credentials(id),
  tenant_id TEXT NOT NULL,
  agent_id TEXT NOT NULL REFERENCES af_agents(id),
  from_version_id TEXT NOT NULL REFERENCES af_agent_versions(id),
  to_version_id TEXT NOT NULL REFERENCES af_agent_versions(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(from_version_id <> to_version_id)
);
CREATE INDEX IF NOT EXISTS idx_af_customer_upgrades_credential
  ON af_customer_version_upgrades(credential_id, created_at DESC);
