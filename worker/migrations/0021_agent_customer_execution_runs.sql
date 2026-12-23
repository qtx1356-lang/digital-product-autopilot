-- Customer execution history is isolated by tenant and immutable agent version.
-- Raw prompts and outputs are retained only for bounded operational review; no bearer tokens or IPs.
CREATE TABLE IF NOT EXISTS af_customer_execution_runs (
  id TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL REFERENCES af_customer_access_credentials(id),
  tenant_id TEXT NOT NULL,
  agent_id TEXT NOT NULL REFERENCES af_agents(id),
  agent_version_id TEXT NOT NULL REFERENCES af_agent_versions(id),
  status TEXT NOT NULL CHECK(status IN ('completed','failed')),
  input_chars INTEGER NOT NULL CHECK(input_chars BETWEEN 1 AND 4000),
  output_json TEXT,
  error_text TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_af_customer_runs_tenant
  ON af_customer_execution_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_customer_runs_agent_version
  ON af_customer_execution_runs(agent_id, agent_version_id, created_at DESC);
