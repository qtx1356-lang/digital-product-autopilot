CREATE TABLE IF NOT EXISTS signup_rate_limits(
 bucket_key TEXT PRIMARY KEY,
 window_start TEXT NOT NULL,
 hits INTEGER NOT NULL DEFAULT 0 CHECK(hits >= 0)
);
CREATE INDEX IF NOT EXISTS signup_rate_limits_window ON signup_rate_limits(window_start);
