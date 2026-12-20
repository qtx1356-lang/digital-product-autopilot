-- Record durable email outreach suppression and reply lifecycle for business leads.
ALTER TABLE business_leads ADD COLUMN email_suppressed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE business_leads ADD COLUMN email_suppression_reason TEXT;
ALTER TABLE business_leads ADD COLUMN email_suppressed_at TEXT;
ALTER TABLE business_leads ADD COLUMN last_email_reply_at TEXT;
ALTER TABLE business_leads ADD COLUMN last_email_reply_classification TEXT;
CREATE INDEX IF NOT EXISTS idx_business_leads_email_suppression ON business_leads(email_suppressed,status,updated_at);

CREATE TABLE IF NOT EXISTS business_reply_sync_state (
  id TEXT PRIMARY KEY CHECK (id='owner'),
  last_checked_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  checked INTEGER NOT NULL DEFAULT 0,
  replies_found INTEGER NOT NULL DEFAULT 0,
  drafts_created INTEGER NOT NULL DEFAULT 0,
  suppressed INTEGER NOT NULL DEFAULT 0,
  bounced INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0
);
