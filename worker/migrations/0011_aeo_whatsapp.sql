-- Add evidence-based AI answer readiness checks and WhatsApp outreach consent tracking.
ALTER TABLE business_leads ADD COLUMN phone_number TEXT;
ALTER TABLE business_leads ADD COLUMN aeo_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE business_leads ADD COLUMN aeo_findings_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE business_leads ADD COLUMN seo_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE business_leads ADD COLUMN whatsapp_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE business_leads ADD COLUMN whatsapp_opt_in_source TEXT;
ALTER TABLE business_leads ADD COLUMN whatsapp_opt_in_at TEXT;
CREATE TABLE IF NOT EXISTS business_channel_events (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  event_type TEXT NOT NULL,
  recipient TEXT,
  provider_message_id TEXT,
  status TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id) REFERENCES business_leads(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_business_channel_events_business ON business_channel_events(business_id, channel, created_at DESC);
