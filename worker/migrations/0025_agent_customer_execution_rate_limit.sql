-- Per-credential rolling-window execution guard to prevent burst abuse and runaway model usage.
ALTER TABLE af_customer_access_credentials
  ADD COLUMN rate_window_started_at TEXT;
ALTER TABLE af_customer_access_credentials
  ADD COLUMN rate_window_count INTEGER NOT NULL DEFAULT 0
  CHECK(rate_window_count BETWEEN 0 AND 10);
