-- Attribute every public demo request to the immutable version actually executed.
ALTER TABLE af_public_demo_usage ADD COLUMN agent_version_id TEXT REFERENCES af_agent_versions(id);
CREATE INDEX IF NOT EXISTS idx_af_public_demo_version_time
  ON af_public_demo_usage(agent_version_id, created_at DESC);
