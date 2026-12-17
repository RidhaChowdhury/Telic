import { sql } from 'drizzle-orm';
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
];

export type SyncDb = BaseSQLiteDatabase<'sync', any, any>;

/** Bring the database to the latest version. Returns the version it ended at. */
export function migrate(db: SyncDb): number {
  const row = db.get<{ user_version: number }>(sql`PRAGMA user_version`);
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
