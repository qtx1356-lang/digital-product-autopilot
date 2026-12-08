ALTER TABLE proposals ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE proposals ADD COLUMN delivery_error TEXT;
ALTER TABLE proposals ADD COLUMN delivery_checked_at TEXT;
