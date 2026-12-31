/** Drafts for later releases. Each joins MIGRATIONS in src/data/db/migrations.ts, in shipping order, when its feature is built. */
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
