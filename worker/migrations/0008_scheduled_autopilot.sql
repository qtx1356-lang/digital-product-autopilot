-- Persistent configuration and audit trail for scheduled FreelancePilot automation.
CREATE TABLE IF NOT EXISTS automation_settings (
  id TEXT PRIMARY KEY,
  skills_json TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  summary_json TEXT,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_started ON automation_runs(started_at DESC);

INSERT OR IGNORE INTO automation_settings (id, skills_json, enabled)
VALUES ('owner', '["WordPress website","SEO","Canva graphic design","YouTube thumbnails","video editing","social media marketing","article writing","Excel data entry"]', 1);
