-- Idempotency records prevent network retries from consuming customer quota twice.
-- The bearer token and raw task input are never persisted in this table.
CREATE TABLE IF NOT EXISTS af_customer_execution_idempotency (
  id TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL REFERENCES af_customer_access_credentials(id),
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','executing','completed','failed')),
  response_status INTEGER CHECK(response_status BETWEEN 200 AND 599),
  response_json TEXT CHECK(response_json IS NULL OR length(response_json)<=12000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(credential_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_af_customer_idempotency_created
  ON af_customer_execution_idempotency(created_at);
