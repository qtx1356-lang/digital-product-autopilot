CREATE TABLE auth_attempts (
  id TEXT PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('register','login')),
  attempted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX auth_attempts_window_idx ON auth_attempts(ip_hash,action,attempted_at);
