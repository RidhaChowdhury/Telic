import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Must describe exactly what MIGRATIONS leaves on disk. scripts/contracts/check.ts compares the two. */
export const records = sqliteTable(
  'records',
  {
    kind: text('kind').notNull(),
    id: text('id').notNull(),
    day: text('day'),
    at: text('at'),
    parent: text('parent'),
    body: text('body', { mode: 'json' }).$type<unknown>(),
    /** The server's version this copy came from. 0 = never sent. */
    version: integer('version').notNull().default(0),
    editedAt: text('edited_at').notNull(),
    deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
    /** Changed since the last backup. This is the outbox. */
    dirty: integer('dirty', { mode: 'boolean' }).notNull().default(true),
    /** Why the server will not take it. Cleared by the next edit. */
    refused: text('refused'),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.id] }),
    index('records_day').on(t.kind, t.day),
    index('records_parent')
      .on(t.kind, t.parent)
      .where(sql`parent IS NOT NULL`),
    index('records_dirty')
      .on(t.editedAt)
      .where(sql`dirty = 1`),
    check('records_body', sql`deleted = 1 OR body IS NOT NULL`),
  ],
);

export const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const consents = sqliteTable('consents', {
  kind: text('kind').primaryKey(),
  granted: integer('granted', { mode: 'boolean' }).notNull(),
  at: text('at').notNull(),
  wording: text('wording').notNull(),
  sent: integer('sent', { mode: 'boolean' }).notNull().default(false),
});

export const foodCache = sqliteTable(
  'food_cache',
  { key: text('key').primaryKey(), body: text('body', { mode: 'json' }).notNull(), fetchedAt: text('fetched_at').notNull() },
  (t) => [index('food_cache_fetched').on(t.fetchedAt)],
);

export const notices = sqliteTable(
  'notices',
  {
    id: text('id').primaryKey(),
    day: text('day').notNull(),
    kind: text('kind').notNull(),
    at: text('at').notNull(),
    state: text('state', { enum: ['planned', 'sent', 'held', 'dropped'] }).notNull(),
  },
  (t) => [index('notices_day').on(t.day)],
);

export const opens = sqliteTable(
  'opens',
  {
    id: integer('id').primaryKey({ autoIncrement: true }).notNull(),
    at: text('at').notNull(),
    /** Minutes after local midnight */ minute: integer('minute').notNull(),
    screen: text('screen').notNull(),
    /** The first screen used in this visit */ first: integer('first', { mode: 'boolean' }).notNull(),
    dayKind: text('day_kind', { enum: ['training', 'rest'] }).notNull(),
    placeId: text('place_id'),
  },
  (t) => [index('opens_at').on(t.at)],
);

/** Never backed up, exported or logged. An unnamed place goes after 14 days. */
export const pins = sqliteTable('pins', {
  placeId: text('place_id').primaryKey(),
  lat: real('lat').notNull(),
  lon: real('lon').notNull(),
  radiusM: integer('radius_m').notNull().default(150),
  named: integer('named', { mode: 'boolean' }).notNull().default(true),
  usedAt: text('used_at').notNull(),
});

export const placeChoices = sqliteTable(
  'place_choices',
  { placeA: text('place_a').notNull(), placeB: text('place_b').notNull(), chosen: text('chosen').notNull() },
  (t) => [primaryKey({ columns: [t.placeA, t.placeB] })],
);

export const placeCards = sqliteTable(
  'place_cards',
  {
    placeId: text('place_id').notNull(),
    card: text('card').notNull(),
    answer: text('answer', { enum: ['yes', 'no'] }),
    ignored: integer('ignored').notNull().default(0),
    at: text('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.placeId, t.card] })],
);

export const coachTurns = sqliteTable('coach_turns', {
  id: text('id').primaryKey(),
  messageId: text('message_id').notNull(),
  state: text('state', { enum: ['sending', 'answering', 'waiting-for-facts', 'stopped', 'done'] }).notNull(),
  partial: text('partial'),
  tries: integer('tries').notNull().default(0),
  startedAt: text('started_at').notNull(),
});

/** Food photos taken with no signal. Five at most, each gone once read or after 7 days. */
export const photoQueue = sqliteTable('photo_queue', {
  id: text('id').primaryKey(),
  file: text('file').notNull(),
  takenAt: text('taken_at').notNull(),
  tries: integer('tries').notNull().default(0),
});

/** coach_fts, the chat search, is a virtual table kept in step by triggers. Drizzle cannot describe it. */
export const schema = {
  records,
  kv,
  consents,
  foodCache,
  notices,
  opens,
  pins,
  placeChoices,
  placeCards,
  coachTurns,
  photoQueue,
};
