-- Anonymous devices: no email, no account. The token is the only credential.
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

-- One row per logged thing (food entry, workout session, recovery check,
-- profile, coach prefs), stored as the phone's JSON. The phone is the source
-- of truth in v1; this is backup and the coach's future reading material.
CREATE TABLE IF NOT EXISTS entries (
  device_id TEXT NOT NULL REFERENCES devices(id),
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (device_id, id)
);
