-- Link a BusinessFix lead to at most one approved project.
ALTER TABLE projects ADD COLUMN source_business_lead_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_source_business_lead
ON projects(source_business_lead_id)
WHERE source_business_lead_id IS NOT NULL;
