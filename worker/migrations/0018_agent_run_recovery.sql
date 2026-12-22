-- Recover abandoned Agent Factory specification builds after a bounded lease timeout.
ALTER TABLE af_build_runs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 3);
CREATE INDEX IF NOT EXISTS idx_af_runs_recovery
  ON af_build_runs(status, started_at, attempt_count);
