-- Rows belong to a person, not a phone. Everything here is added beside the old tables; nothing is
-- dropped, so the old Worker keeps working until the new one is deployed.

-- A phone's first need for the server makes a nameless person. Signing in names them, or joins the
-- phone to the person who already has that Apple ID.
CREATE TABLE people (
  id TEXT PRIMARY KEY NOT NULL,
  apple_sub TEXT UNIQUE,
  name TEXT,
  adult INTEGER CHECK (adult IN (0, 1)),
  created_at TEXT NOT NULL,
  seen_at TEXT NOT NULL
);
INSERT INTO people (id, apple_sub, name, created_at, seen_at) SELECT id, apple_sub, name, created_at, created_at FROM accounts;
INSERT INTO people (id, created_at, seen_at) SELECT id, created_at, created_at FROM devices WHERE account_id IS NULL;

ALTER TABLE devices ADD COLUMN person_id TEXT REFERENCES people (id);
ALTER TABLE devices ADD COLUMN seen_at TEXT;
UPDATE devices SET person_id = coalesce(account_id, id);
CREATE INDEX devices_person ON devices (person_id);

-- One number for the whole database, raised once per batch, gives every phone a cursor to read from.
CREATE TABLE sync_clock (id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1), seq INTEGER NOT NULL);
INSERT INTO sync_clock (id, seq) VALUES (1, 1);

CREATE TABLE records (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  version INTEGER NOT NULL,
  edited_at TEXT NOT NULL,
  seq INTEGER NOT NULL,
  body TEXT,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  device_id TEXT,
  received_at TEXT NOT NULL,
  PRIMARY KEY (person_id, id),
  CHECK (deleted = 1 OR body IS NOT NULL)
);
CREATE INDEX records_seq ON records (person_id, seq, id);
CREATE INDEX records_kind ON records (person_id, kind);

-- The newest copy of each old entry becomes version 1.
INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, device_id, received_at)
SELECT person_id, id, kind, 1, updated_at, 1, body, deleted, device_id, updated_at
FROM (
  SELECT d.person_id, e.*, row_number() OVER (PARTITION BY d.person_id, e.id ORDER BY e.updated_at DESC, e.device_id) AS place
  FROM entries e JOIN devices d ON d.id = e.device_id
)
WHERE place = 1 AND (deleted = 1 OR body IS NOT NULL);

CREATE TABLE consents (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  granted INTEGER NOT NULL CHECK (granted IN (0, 1)),
  at TEXT NOT NULL,
  wording TEXT NOT NULL,
  PRIMARY KEY (person_id, kind)
);
