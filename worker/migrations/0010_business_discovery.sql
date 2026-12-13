-- Business opportunity discovery and productized-service pipeline.
CREATE TABLE IF NOT EXISTS business_leads (
  id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  website_url TEXT NOT NULL,
  segment TEXT NOT NULL,
  market TEXT NOT NULL,
  country TEXT,
  source_url TEXT,
  public_email TEXT,
  contact_url TEXT,
  audit_score INTEGER NOT NULL DEFAULT 0,
  problem_summary TEXT,
  findings_json TEXT NOT NULL DEFAULT '[]',
  recommended_offer TEXT,
  status TEXT NOT NULL DEFAULT 'discovered',
  last_audited_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(website_url)
);
CREATE TABLE IF NOT EXISTS business_audits (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  http_status INTEGER,
  page_title TEXT,
  meta_description TEXT,
  checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  score INTEGER NOT NULL DEFAULT 0,
  findings_json TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY (business_id) REFERENCES business_leads(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS business_outreach_drafts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  recipient TEXT,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  approved_at TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id) REFERENCES business_leads(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS business_discovery_runs (
  id TEXT PRIMARY KEY,
  market TEXT NOT NULL,
  segments_json TEXT NOT NULL,
  businesses_found INTEGER NOT NULL DEFAULT 0,
  websites_audited INTEGER NOT NULL DEFAULT 0,
  leads_saved INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_business_leads_status_score ON business_leads(status, audit_score DESC);
CREATE INDEX IF NOT EXISTS idx_business_audits_business ON business_audits(business_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_outreach_status ON business_outreach_drafts(status, created_at DESC);
