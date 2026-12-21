-- One-time execution state for approved external actions.
ALTER TABLE agent_approvals ADD COLUMN execution_status TEXT NOT NULL DEFAULT 'not_started';
ALTER TABLE agent_approvals ADD COLUMN execution_started_at TEXT;
ALTER TABLE agent_approvals ADD COLUMN execution_completed_at TEXT;
ALTER TABLE agent_approvals ADD COLUMN execution_result_json TEXT;

CREATE INDEX IF NOT EXISTS idx_agent_approvals_execution
  ON agent_approvals(status, execution_status, requested_at);

-- Concurrent requests for the same immutable action cannot create duplicate pending approvals.
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_approvals_pending_payload
  ON agent_approvals(payload_sha256) WHERE status = 'pending';
