-- Store safe metadata for public business enquiry forms. Hidden field values are never stored.
ALTER TABLE business_leads ADD COLUMN contact_forms_json TEXT NOT NULL DEFAULT '[]';
