-- Durable, owner-approved contact-form submission queue with duplicate protection.
CREATE TABLE IF NOT EXISTS contact_form_submissions (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business_leads(id) ON DELETE CASCADE,
  form_page_url TEXT NOT NULL,
  action_url TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('owner_approved','submitting','submitted','rejected','uncertain','owner_confirmed_not_submitted')),
  idempotency_key TEXT NOT NULL UNIQUE,
  lawful_basis TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_contact_form_submissions_status_created
ON contact_form_submissions(status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_form_one_active_per_business
ON contact_form_submissions(business_id)
WHERE status IN ('owner_approved','submitting','submitted','uncertain');
