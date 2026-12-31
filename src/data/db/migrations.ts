import { sql, type SQL } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

/**
 * Forward-only migrations. Index n moves the database from user_version n to
 * n + 1. Never edit a shipped entry; add a new one.
 */
export const MIGRATIONS: readonly (readonly string[])[] = [
  [
    `CREATE TABLE food_entries (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL)`,
    `CREATE INDEX food_entries_day ON food_entries (day)`,
    `CREATE TABLE workout_sessions (id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, body TEXT NOT NULL)`,
    `CREATE INDEX workout_sessions_day ON workout_sessions (day)`,
    `CREATE TABLE recovery_checks (day TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL)`,
    `CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
  ],
  // Release 1. One table for every record, sets on their own, and what the phone keeps to itself.
  [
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
    `CREATE TABLE coach_turns (id TEXT PRIMARY KEY NOT NULL, message_id TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('sending', 'answering', 'waiting-for-facts', 'stopped', 'done')), partial TEXT, tries INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL)`,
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

    // What is already saved, one record each. Everything is marked dirty and at version 0: the server's copies have no
    // version this phone knows, so its next sync compares the edit times. Those have to be right, or an old copy here
    // would beat a newer one from another phone. What had not been sent yet changed at the latest when the list of
    // that was last written. All the rest was sent, so it is no newer than the last backup.
    `CREATE TABLE moving_unsent (id TEXT PRIMARY KEY NOT NULL, at TEXT NOT NULL)`,
    `INSERT INTO moving_unsent (id, at)
      SELECT x.key, strftime('%Y-%m-%dT%H:%M:%S', o.updated_at / 1000, 'unixepoch') || printf('.%03dZ', o.updated_at % 1000)
      FROM kv o, json_each(o.value, '$.v') x WHERE o.key = 'outbox' AND json_type(o.value, '$.v') = 'object'`,
    // The key of a lift is the one of its plan, or its place when it was typed in by name. An imported workout can hold
    // one lift twice, so the second gets a key of its own. The server splits an old backup the same way (0006_records.sql).
    `CREATE TABLE moving_lifts (session TEXT NOT NULL, place INTEGER NOT NULL, key TEXT NOT NULL, lift TEXT NOT NULL, PRIMARY KEY (session, place))`,
    `INSERT INTO moving_lifts (session, place, key, lift)
      SELECT session, place, CASE WHEN nth = 1 THEN name ELSE name || '~' || nth END, lift FROM (
        SELECT *, row_number() OVER (PARTITION BY session, name ORDER BY place) AS nth FROM (
          SELECT s.id AS session, e.key AS place, e.value AS lift,
            CASE WHEN json_type(e.value, '$.plan.key') = 'text' THEN json_extract(e.value, '$.plan.key') ELSE 'x' || e.key END AS name
          FROM workout_sessions s, json_each(s.body, '$.exercises') e
        )
      )`,
    `INSERT INTO records (kind, id, day, at, body, edited_at)
      SELECT 'food', f.id, f.day, f.at, f.body, coalesce(m.at, f.at)
      FROM food_entries f LEFT JOIN moving_unsent m ON m.id = 'food:' || f.id ORDER BY f.at, f.id`,
    `INSERT INTO records (kind, id, day, at, body, edited_at)
      SELECT 'session', s.id, s.day, s.started_at,
        json_set(s.body, '$.exercises', json((
          SELECT json_group_array(json(head)) FROM (
            SELECT json_set(json_remove(lift, '$.sets'), '$.key', key) AS head FROM moving_lifts WHERE session = s.id ORDER BY place
          )
        ))),
        coalesce(m.at, s.ended_at, s.started_at)
      FROM workout_sessions s LEFT JOIN moving_unsent m ON m.id = 'session:' || s.id ORDER BY s.started_at, s.id`,
    // Two sets that would get the same id both stay.
    `INSERT INTO records (kind, id, parent, body, edited_at)
      SELECT 'set', id, session, json_set(one, '$.id', id, '$.sessionId', session, '$.exerciseKey', lift, '$.order', place), at FROM (
        SELECT *, CASE WHEN nth = 1 THEN named ELSE named || '~' || nth END AS id FROM (
          SELECT *, row_number() OVER (PARTITION BY named ORDER BY session, lift_place, place) AS nth FROM (
            SELECT l.session, l.place AS lift_place, l.key AS lift, t.key AS place, t.value AS one, r.edited_at AS at,
              replace(l.session || '.' || l.key || '.' || t.key, ' ', '_') AS named
            FROM moving_lifts l JOIN records r ON r.kind = 'session' AND r.id = l.session, json_each(l.lift, '$.sets') t
          )
        )
      ) ORDER BY session, lift_place, place`,
    // An older build made an empty check when Recovery was opened. It says nothing, so it loses to any other.
    `INSERT INTO records (kind, id, day, body, edited_at)
      SELECT 'check', c.day, c.day, json_set(c.body, '$.waterMl', 0),
        CASE WHEN json_extract(c.body, '$.viewedAt') IS NULL AND json_extract(c.body, '$.feel') IS NULL THEN '1970-01-01T00:00:00.000Z'
          ELSE coalesce(m.at, json_extract(c.body, '$.viewedAt'), c.day || 'T12:00:00.000Z') END
      FROM recovery_checks c LEFT JOIN moving_unsent m ON m.id = 'check:' || c.day ORDER BY c.day`,
    `INSERT INTO records (kind, id, day, at, body, edited_at)
      SELECT 'water', json_extract(w.value, '$.id'), json_extract(w.value, '$.day'), json_extract(w.value, '$.at'), w.value,
        coalesce(m.at, json_extract(w.value, '$.at'))
      FROM kv, json_each(kv.value, '$.v') w LEFT JOIN moving_unsent m ON m.id = 'water:' || json_extract(w.value, '$.id')
      WHERE kv.key = 'water' ORDER BY w.key
      ON CONFLICT (kind, id) DO NOTHING`,
    // Before water was logged drink by drink, the check of a day held one number. The id is the one later builds gave it.
    `INSERT INTO records (kind, id, day, at, body, edited_at)
      SELECT 'water', 'w' || c.day, c.day, c.day || 'T12:00:00.000Z',
        json_object('id', 'w' || c.day, 'day', c.day, 'at', c.day || 'T12:00:00.000Z', 'ml', json_extract(c.body, '$.waterMl'), 'vessel', NULL),
        coalesce(m.at, c.day || 'T12:00:00.000Z')
      FROM recovery_checks c LEFT JOIN moving_unsent m ON m.id = 'check:' || c.day
      WHERE json_extract(c.body, '$.waterMl') > 0 AND 'water:w' || c.day NOT IN (SELECT id FROM moving_unsent) ORDER BY c.day
      ON CONFLICT (kind, id) DO NOTHING`,
    // Every phone has these three, also when nobody chose anything. One that was never edited here, or came from the
    // server, loses to any copy the server has.
    `INSERT INTO records (kind, id, body, edited_at)
      SELECT kv.key, kv.key, json_extract(kv.value, '$.v'), coalesce(m.at, min(
        strftime('%Y-%m-%dT%H:%M:%S', kv.updated_at / 1000, 'unixepoch') || printf('.%03dZ', kv.updated_at % 1000),
        CASE WHEN EXISTS (SELECT 1 FROM kv r, json_each(r.value, '$.v') x WHERE r.key = 'received' AND x.key = kv.key) THEN '1970-01-01T00:00:00.000Z'
          ELSE coalesce((SELECT json_extract(b.value, '$.v') FROM kv b WHERE b.key = 'lastSyncAt'), '1970-01-01T00:00:00.000Z') END
      ))
      FROM kv LEFT JOIN moving_unsent m ON m.id = kv.key WHERE kv.key IN ('profile', 'prefs', 'lifting')`,
    `INSERT INTO records (kind, id, body, edited_at)
      SELECT lists.kind, json_extract(r.value, '$.id'), r.value, coalesce(m.at, min(
        strftime('%Y-%m-%dT%H:%M:%S', kv.updated_at / 1000, 'unixepoch') || printf('.%03dZ', kv.updated_at % 1000),
        CASE WHEN EXISTS (SELECT 1 FROM kv g, json_each(g.value, '$.v') x WHERE g.key = 'received' AND x.key = lists.kind || ':' || json_extract(r.value, '$.id'))
          THEN '1970-01-01T00:00:00.000Z'
          ELSE coalesce((SELECT json_extract(b.value, '$.v') FROM kv b WHERE b.key = 'lastSyncAt'), '1970-01-01T00:00:00.000Z') END
      ))
      FROM (SELECT 'routines' AS list, 'routine' AS kind UNION ALL SELECT 'programs', 'program' UNION ALL SELECT 'customExercises', 'exercise') lists
        JOIN kv ON kv.key = lists.list, json_each(kv.value, '$.v') r
        LEFT JOIN moving_unsent m ON m.id = lists.kind || ':' || json_extract(r.value, '$.id')
      WHERE true ORDER BY lists.kind, r.key
      ON CONFLICT (kind, id) DO NOTHING`,
    // Not sent, and not here: it was removed, and the server has to hear that.
    `INSERT INTO records (kind, id, edited_at, deleted)
      SELECT substr(m.id, 1, instr(m.id, ':') - 1), substr(m.id, instr(m.id, ':') + 1), m.at, 1 FROM moving_unsent m
      WHERE substr(m.id, 1, instr(m.id, ':') - 1) IN ('food', 'water', 'session', 'routine', 'program', 'exercise')
        AND length(m.id) > instr(m.id, ':')
      ON CONFLICT (kind, id) DO NOTHING`,
    `INSERT INTO consents (kind, granted, at, wording, sent)
      SELECT c.key, json_extract(c.value, '$.granted'), json_extract(c.value, '$.at'), json_extract(c.value, '$.wording'),
        NOT EXISTS (SELECT 1 FROM kv w, json_each(w.value, '$.v') x WHERE w.key = 'consentOutbox' AND x.key = c.key)
      FROM kv, json_each(kv.value, '$.v') c WHERE kv.key = 'consents'`,
    `DROP TABLE moving_lifts`,
    `DROP TABLE moving_unsent`,

    // What was moved stays under new names until a later release, so the move can be undone.
    `ALTER TABLE food_entries RENAME TO v1_food_entries`,
    `ALTER TABLE workout_sessions RENAME TO v1_workout_sessions`,
    `ALTER TABLE recovery_checks RENAME TO v1_recovery_checks`,
    `UPDATE kv SET key = 'v1.' || key WHERE key IN
      ('profile', 'prefs', 'lifting', 'routines', 'programs', 'customExercises', 'water', 'outbox', 'received', 'rev', 'consents', 'consentOutbox')`,
  ],
];

export type SyncDb = BaseSQLiteDatabase<'sync', any, any>;

/**
 * The first row. Never `db.get` with a query of one's own: on the phone it reads one row and leaves the query open, and
 * SQLite drops no table while a query is open ("database table is locked"). `all` reads to the end, which closes it.
 */
export const first = <T>(db: SyncDb, query: SQL): T | undefined => db.all<T>(query)[0];

/** Bring the database to the latest version. Returns the version it ended at. */
export function migrate(db: SyncDb): number {
  const row = first<{ user_version: number }>(db, sql`PRAGMA user_version`);
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const steps = MIGRATIONS[version]!;
    const next = version + 1;
    db.transaction((tx) => {
      for (const stmt of steps) tx.run(sql.raw(stmt));
      tx.run(sql.raw(`PRAGMA user_version = ${next}`));
    });
    version = next;
  }
  return version;
}
