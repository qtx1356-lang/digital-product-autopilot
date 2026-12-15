ALTER TABLE followup_tasks ADD COLUMN assigned_to_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE followup_tasks ADD COLUMN completed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE followup_tasks ADD COLUMN outcome_code TEXT CHECK(outcome_code IN ('reengaged','no_response','needs_support','payment_resolved','renewed','other'));
ALTER TABLE followup_tasks ADD COLUMN outcome_notes TEXT NOT NULL DEFAULT '';
ALTER TABLE followup_tasks ADD COLUMN updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX followup_tasks_assignee_idx ON followup_tasks(tenant_id,assigned_to_user_id,status,due_at);
CREATE INDEX followup_tasks_completed_idx ON followup_tasks(tenant_id,completed_at DESC);
