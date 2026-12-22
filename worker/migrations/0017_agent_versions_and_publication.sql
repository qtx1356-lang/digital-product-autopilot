-- Immutable, reviewed Agent Factory releases and listing publication linkage.
CREATE TABLE IF NOT EXISTS af_agent_versions (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES af_agents(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  quality_report_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(agent_id, version)
);
ALTER TABLE af_listings ADD COLUMN agent_version_id TEXT REFERENCES af_agent_versions(id);
CREATE INDEX IF NOT EXISTS idx_af_agent_versions_agent ON af_agent_versions(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_listings_version ON af_listings(agent_version_id);
