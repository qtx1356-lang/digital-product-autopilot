-- Prevent overlapping scheduled/manual YouTube refresh calls.
ALTER TABLE af_platform_connections ADD COLUMN refresh_lock_until TEXT;
