import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Telic's on-phone store. Rows carry the fields we query by (day, times) as
 * columns and the full record as JSON in `body`, so the store can grow richer
 * than Apple Health without a migration for every new field.
 *
 * Keep this in step with MIGRATIONS in migrations.ts: the DDL there is the
 * truth on disk, and the tests check the two agree.
 */
export const foodEntries = sqliteTable(
  'food_entries',
  {
    id: text('id').primaryKey(),
    day: text('day').notNull(),
    at: text('at').notNull(),
    body: text('body', { mode: 'json' }).notNull(),
  },
  (t) => [index('food_entries_day').on(t.day)],
);

export const workoutSessions = sqliteTable(
  'workout_sessions',
  {
    id: text('id').primaryKey(),
    day: text('day').notNull(),
    startedAt: text('started_at').notNull(),
    endedAt: text('ended_at'),
    body: text('body', { mode: 'json' }).notNull(),
  },
  (t) => [index('workout_sessions_day').on(t.day)],
);

export const recoveryChecks = sqliteTable('recovery_checks', {
  day: text('day').primaryKey(),
  body: text('body', { mode: 'json' }).notNull(),
});

/** Single records (profile, prefs, entitlement, sync state), one JSON value per key. */
export const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const schema = { foodEntries, workoutSessions, recoveryChecks, kv };
