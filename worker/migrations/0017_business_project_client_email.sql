-- Preserve the agreed client contact email for project and payment follow-up.
ALTER TABLE projects ADD COLUMN client_email TEXT;
ALTER TABLE payments ADD COLUMN client_email TEXT;
