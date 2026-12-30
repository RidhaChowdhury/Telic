/**
 * The phone's database, step by step. Moves to src/data/db/migrations.ts in the first build task;
 * `migrate()` there stays as it is. Index n takes the file from user_version n to n + 1, in one
 * transaction. A shipped step is never edited: phones already ran it.
 */
const key = `coalesce(json_extract(e.value, '$.plan.key'), 'x' || e.key)`;
const setId = `replace(s.id || '.' || ${key} || '.' || t.key, ' ', '_')`;
const msToIso = (col: string) => `strftime('%Y-%m-%dT%H:%M:%fZ', ${col} / 1000.0, 'unixepoch')`;

/** Shipped in December 2026. Frozen. */
const v1 = [
  `CREATE TABLE food_entries (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL)`,
  `CREATE INDEX food_entries_day ON food_entries (day)`,
  `CREATE TABLE workout_sessions (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, body TEXT NOT NULL)`,
  `CREATE INDEX workout_sessions_day ON workout_sessions (day)`,
  `CREATE TABLE recovery_checks (day TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL)`,
  `CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
];

/** Release 1. One table for every record, sets on their own, and what the phone keeps to itself. */
const v2 = [
  `CREATE TABLE records (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    day TEXT,
    at TEXT,
    parent TEXT,
    body TEXT,
    version INTEGER NOT NULL DEFAULT 0,
    edited_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
    dirty INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
    refused TEXT,
    PRIMARY KEY (kind, id),
    CHECK (deleted = 1 OR body IS NOT NULL)
  )`,
  `CREATE INDEX records_day ON records (kind, day)`,
  `CREATE INDEX records_parent ON records (kind, parent) WHERE parent IS NOT NULL`,
  `CREATE INDEX records_dirty ON records (edited_at) WHERE dirty = 1`,

  `CREATE TABLE consents (kind TEXT PRIMARY KEY NOT NULL, granted INTEGER NOT NULL CHECK (granted IN (0, 1)), at TEXT NOT NULL, wording TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0 CHECK (sent IN (0, 1)))`,
  `CREATE TABLE food_cache (key TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL, fetched_at TEXT NOT NULL)`,
  `CREATE INDEX food_cache_fetched ON food_cache (fetched_at)`,
  `CREATE TABLE notices (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('planned', 'sent', 'held', 'dropped')))`,
  `CREATE INDEX notices_day ON notices (day)`,
  `CREATE TABLE opens (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, at TEXT NOT NULL, minute INTEGER NOT NULL CHECK (minute BETWEEN 0 AND 1439), screen TEXT NOT NULL, first INTEGER NOT NULL CHECK (first IN (0, 1)), day_kind TEXT NOT NULL CHECK (day_kind IN ('training', 'rest')), place_id TEXT)`,
  `CREATE INDEX opens_at ON opens (at)`,
  // Where places are. In a table of its own so no backup code ever has it in hand.
  `CREATE TABLE pins (place_id TEXT PRIMARY KEY NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, radius_m INTEGER NOT NULL DEFAULT 150, named INTEGER NOT NULL DEFAULT 1 CHECK (named IN (0, 1)), used_at TEXT NOT NULL)`,
  `CREATE TABLE place_choices (place_a TEXT NOT NULL, place_b TEXT NOT NULL, chosen TEXT NOT NULL, PRIMARY KEY (place_a, place_b))`,
  `CREATE TABLE place_cards (place_id TEXT NOT NULL, card TEXT NOT NULL, answer TEXT CHECK (answer IN ('yes', 'no')), ignored INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, PRIMARY KEY (place_id, card))`,
  `CREATE TABLE coach_turns (id TEXT PRIMARY KEY NOT NULL, message_id TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('sending', 'answering', 'waiting-for-facts', 'failed', 'done')), partial TEXT, tries INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL)`,
  `CREATE TABLE photo_queue (id TEXT PRIMARY KEY NOT NULL, file TEXT NOT NULL, taken_at TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0)`,
  // Search over the whole chat. Triggers keep it in step, whoever writes the record.
  `CREATE VIRTUAL TABLE coach_fts USING fts5 (id UNINDEXED, text, tokenize = 'unicode61 remove_diacritics 2')`,
  `CREATE TRIGGER coach_said AFTER INSERT ON records WHEN new.kind = 'coach_message' AND new.deleted = 0 BEGIN
     INSERT INTO coach_fts (id, text) VALUES (new.id, json_extract(new.body, '$.text')); END`,
  `CREATE TRIGGER coach_changed AFTER UPDATE ON records WHEN new.kind = 'coach_message' BEGIN
     DELETE FROM coach_fts WHERE id = old.id;
     INSERT INTO coach_fts (id, text) SELECT new.id, json_extract(new.body, '$.text') WHERE new.deleted = 0; END`,
  `CREATE TRIGGER coach_gone AFTER DELETE ON records WHEN old.kind = 'coach_message' BEGIN
     DELETE FROM coach_fts WHERE id = old.id; END`,

  // Move what is already saved. Everything is marked dirty, so it goes up once a yes is given.
  `INSERT INTO records (kind, id, day, at, body, edited_at) SELECT 'food', id, day, at, body, at FROM food_entries`,
  `INSERT INTO records (kind, id, day, at, body, edited_at)
     SELECT 'session', s.id, s.day, s.started_at,
       json_set(s.body, '$.exercises', json((
         SELECT json_group_array(json(x.head)) FROM (
           SELECT json_set(json_remove(e.value, '$.sets'), '$.key', ${key}) AS head FROM json_each(s.body, '$.exercises') e ORDER BY e.key
         ) x))),
       coalesce(s.ended_at, s.started_at)
     FROM workout_sessions s`,
  `INSERT INTO records (kind, id, parent, body, edited_at)
     SELECT 'set', ${setId}, s.id,
       json_set(t.value, '$.id', ${setId}, '$.sessionId', s.id, '$.exerciseKey', ${key}, '$.order', t.key),
       coalesce(s.ended_at, s.started_at)
     FROM workout_sessions s, json_each(s.body, '$.exercises') e, json_each(e.value, '$.sets') t`,
  `INSERT INTO records (kind, id, day, body, edited_at) SELECT 'check', day, day, json_set(body, '$.waterMl', 0), day || 'T12:00:00.000Z' FROM recovery_checks`,
  `INSERT INTO records (kind, id, day, at, body, edited_at)
     SELECT 'water', 'w' || day, day, day || 'T12:00:00.000Z',
       json_object('id', 'w' || day, 'day', day, 'at', day || 'T12:00:00.000Z', 'ml', json_extract(body, '$.waterMl'), 'vessel', NULL),
       day || 'T12:00:00.000Z'
     FROM recovery_checks WHERE json_extract(body, '$.waterMl') > 0`,
  `INSERT INTO records (kind, id, body, edited_at) SELECT key, key, json_extract(value, '$.v'), ${msToIso('updated_at')} FROM kv WHERE key IN ('profile', 'prefs', 'lifting')`,
  ...(
    [
      ['routines', 'routine'],
      ['programs', 'program'],
      ['customExercises', 'exercise'],
    ] as const
  ).map(
    ([from, kind]) =>
      `INSERT INTO records (kind, id, body, edited_at) SELECT '${kind}', json_extract(r.value, '$.id'), r.value, ${msToIso('kv.updated_at')} FROM kv, json_each(kv.value, '$.v') r WHERE kv.key = '${from}'`,
  ),

  // The old tables stay under new names until a later release, so the move can be undone.
  `ALTER TABLE food_entries RENAME TO v1_food_entries`,
  `ALTER TABLE workout_sessions RENAME TO v1_workout_sessions`,
  `ALTER TABLE recovery_checks RENAME TO v1_recovery_checks`,
];

export const MIGRATIONS: readonly (readonly string[])[] = [v1, v2];

/** Drafts for later releases. Each joins MIGRATIONS, in shipping order, when its feature is built. */
export const LATER: Readonly<Record<string, readonly string[]>> = {
  'R1.1 health files': [
    `CREATE TABLE health_uploads (category TEXT NOT NULL, day TEXT NOT NULL, bytes INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('waiting', 'sent')), edited_at TEXT NOT NULL, PRIMARY KEY (category, day))`,
    `CREATE TABLE health_anchors (type TEXT PRIMARY KEY NOT NULL, anchor TEXT NOT NULL, at TEXT NOT NULL)`,
  ],
  'R1.1 crew': [`CREATE TABLE crew_cache (key TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL, fetched_at TEXT NOT NULL)`],
  'R1.2 runs': [`CREATE TABLE tracks (session_id TEXT PRIMARY KEY NOT NULL, file TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, edited_at TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0 CHECK (sent IN (0, 1)))`],
  'R1.2 machines': [
    `CREATE TABLE last_weights (place_id TEXT NOT NULL, exercise_id TEXT NOT NULL, machine_id TEXT NOT NULL DEFAULT '', weight_kg REAL NOT NULL, reps INTEGER, at TEXT NOT NULL, PRIMARY KEY (place_id, exercise_id, machine_id))`,
  ],
  'LATER place list': [
    `CREATE TABLE ignored_spots (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, created_at TEXT NOT NULL)`,
    `CREATE TABLE place_cells (cell TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL, etag TEXT, fetched_at TEXT NOT NULL)`,
    `CREATE TABLE reports_out (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, place_id TEXT NOT NULL, piece TEXT NOT NULL, action TEXT NOT NULL, day TEXT NOT NULL, reporter_key TEXT NOT NULL, sent_at TEXT)`,
  ],
};
