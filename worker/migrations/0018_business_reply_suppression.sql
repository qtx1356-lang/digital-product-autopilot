-- Record durable email outreach suppression and reply lifecycle for business leads.
ALTER TABLE business_leads ADD COLUMN email_suppressed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE business_leads ADD COLUMN email_suppression_reason TEXT;
ALTER TABLE business_leads ADD COLUMN email_suppressed_at TEXT;
ALTER TABLE business_leads ADD COLUMN last_email_reply_at TEXT;
ALTER TABLE business_leads ADD COLUMN last_email_reply_classification TEXT;
CREATE INDEX IF NOT EXISTS idx_business_leads_email_suppression ON business_leads(email_suppressed,status,updated_at);
