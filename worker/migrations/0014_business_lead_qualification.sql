-- Persist homepage business-fit verification and keep legacy prospects unverified until re-audited.
ALTER TABLE business_leads ADD COLUMN qualification_status TEXT NOT NULL DEFAULT 'legacy_unverified';
