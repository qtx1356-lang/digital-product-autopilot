-- Immutable, expiring approval records with a durable workflow wake-up.
ALTER TABLE agent_approvals ADD COLUMN payload_sha256 TEXT;
ALTER TABLE agent_approvals ADD COLUMN expires_at TEXT;
ALTER TABLE agent_approvals ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'not_started';

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_approvals_one_pending_action
  ON agent_approvals(task_id, action_type) WHERE status = 'pending';
