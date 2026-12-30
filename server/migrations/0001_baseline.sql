-- People: one row per Sign in with Apple identity. Apple's "sub" is stable per app.
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  apple_sub TEXT NOT NULL UNIQUE,
  name TEXT,
  created_at TEXT NOT NULL
);

-- Phones. Each gets a random token; signing in links it to an account so a new
-- phone signed in to the same Apple ID gets the same data back.
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  account_id TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_account ON devices(account_id);

-- One row per logged thing (food entry, workout session, recovery check,
-- profile, coach prefs), stored as the phone's JSON. The phone is the source
-- of truth; this is backup, restore and the coach's reading material.
CREATE TABLE IF NOT EXISTS entries (
  device_id TEXT NOT NULL REFERENCES devices(id),
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (device_id, id)
);
