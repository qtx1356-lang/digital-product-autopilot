-- Reserve a conservative per-build ceiling before model inference starts.
-- The ledger is append-only: failed and interrupted attempts remain charged for that UTC day.
CREATE TABLE IF NOT EXISTS af_inference_budget_reservations (
  reservation_key TEXT PRIMARY KEY,
  build_run_id TEXT NOT NULL,
  attempt_number INTEGER NOT NULL CHECK (attempt_number BETWEEN 1 AND 2),
  agent_id TEXT NOT NULL,
  budget_day TEXT NOT NULL,
  reserved_calls INTEGER NOT NULL CHECK (reserved_calls > 0),
  reserved_output_tokens INTEGER NOT NULL CHECK (reserved_output_tokens > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (build_run_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_af_inference_budget_day
  ON af_inference_budget_reservations (budget_day);

 
CREATE TRIGGER IF NOT EXISTS af_inference_budget_reservations_no_update
BEFORE UPDATE ON af_inference_budget_reservations
BEGIN
  SELECT RAISE(ABORT, 'Agent Factory inference budget reservations are immutable');
END;

CREATE TRIGGER IF NOT EXISTS af_inference_budget_reservations_no_delete
BEFORE DELETE ON af_inference_budget_reservations
BEGIN
  SELECT RAISE(ABORT, 'Agent Factory inference budget reservations cannot be deleted');
END;
