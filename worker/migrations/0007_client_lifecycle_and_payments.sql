-- Extend the existing workspace without replacing or deleting any records.
ALTER TABLE proposals ADD COLUMN reply_classification TEXT NOT NULL DEFAULT 'needs_review';
ALTER TABLE projects ADD COLUMN deliverable_url TEXT;
ALTER TABLE projects ADD COLUMN progress_notes TEXT;
ALTER TABLE payments ADD COLUMN invoice_number TEXT;
ALTER TABLE payments ADD COLUMN invoice_url TEXT;
ALTER TABLE payments ADD COLUMN payment_link_url TEXT;

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);

CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
