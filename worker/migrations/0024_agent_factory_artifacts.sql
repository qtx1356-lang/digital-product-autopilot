-- Immutable, checksummed release artifacts stored in R2; D1 stores ownership and integrity metadata.
CREATE TABLE IF NOT EXISTS af_agent_artifacts (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES af_agents(id),
  agent_version_id TEXT NOT NULL REFERENCES af_agent_versions(id),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 5 AND 40),
  artifact_type TEXT NOT NULL CHECK(artifact_type IN ('package_json','package_zip','agent_code')),
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL CHECK(content_type IN ('application/json; charset=utf-8','application/zip','application/javascript; charset=utf-8')),
  size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 8388608),
  sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  etag TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(agent_version_id,artifact_type)
);
CREATE INDEX IF NOT EXISTS idx_af_agent_artifacts_agent_version
  ON af_agent_artifacts(agent_id,agent_version_id,artifact_type);
