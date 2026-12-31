import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Must describe exactly what server/migrations leaves in D1. scripts/contracts/check.ts compares the two. */
const bool = (name: string) => integer(name, { mode: 'boolean' });

/** Before release 1. Still written by the old Worker until the new one is live, then dropped. */
export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  appleSub: text('apple_sub').notNull().unique(),
  name: text('name'),
  createdAt: text('created_at').notNull(),
});

export const people = sqliteTable('people', {
  id: text('id').primaryKey(),
  /** Apple's stable id for this person in this app. Null until they sign in. */
  appleSub: text('apple_sub').unique(),
  name: text('name'),
  /** From the age check. Null = not known yet. 0 closes targets and the coach. */
  adult: bool('adult'),
  createdAt: text('created_at').notNull(),
  seenAt: text('seen_at').notNull(),
});
const personId = () =>
  text('person_id')
    .notNull()
    .references(() => people.id, { onDelete: 'cascade' });

export const devices = sqliteTable(
  'devices',
  {
    id: text('id').primaryKey(),
    /** SHA-256 of the token. The token itself is only on the phone. */
    tokenHash: text('token_hash').notNull().unique(),
    accountId: text('account_id').references(() => accounts.id),
    createdAt: text('created_at').notNull(),
    personId: text('person_id').references(() => people.id),
    seenAt: text('seen_at'),
  },
  (t) => [index('devices_account').on(t.accountId), index('devices_person').on(t.personId)],
);

/** Before release 1. Its newest rows were copied to `records`, and nothing writes to it any more. */
export const entries = sqliteTable(
  'entries',
  {
    deviceId: text('device_id')
      .notNull()
      .references(() => devices.id),
    id: text('id').notNull(),
    kind: text('kind').notNull(),
    body: text('body'),
    deleted: integer('deleted').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.deviceId, t.id] })],
);

export const syncClock = sqliteTable(
  'sync_clock',
  { id: integer('id').primaryKey().notNull(), seq: integer('seq').notNull() },
  () => [check('one_row', sql`id = 1`)],
);

export const records = sqliteTable(
  'records',
  {
    personId: personId(),
    /** "kind:id" */
    id: text('id').notNull(),
    kind: text('kind').notNull(),
    version: integer('version').notNull(),
    editedAt: text('edited_at').notNull(),
    seq: integer('seq').notNull(),
    body: text('body'),
    deleted: bool('deleted').notNull().default(false),
    deviceId: text('device_id'),
    receivedAt: text('received_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.personId, t.id] }),
    index('records_seq').on(t.personId, t.seq, t.id),
    index('records_kind').on(t.personId, t.kind),
    index('records_session')
      .on(t.personId, sql`json_extract(body, '$.sessionId')`)
      .where(sql`kind = 'set'`),
    check('records_body', sql`deleted = 1 OR body IS NOT NULL`),
  ],
);

/** A number and no id: what it was about is gone. See forgetRefused in server/src/consents.ts. */
export const versionFloors = sqliteTable(
  'version_floors',
  {
    personId: personId(),
    kind: text('kind').notNull(),
    version: integer('version').notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.kind] })],
);

export const consents = sqliteTable(
  'consents',
  {
    personId: personId(),
    kind: text('kind').notNull(),
    granted: bool('granted').notNull(),
    at: text('at').notNull(),
    wording: text('wording').notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.kind] })],
);

export const entitlements = sqliteTable(
  'entitlements',
  {
    personId: text('person_id')
      .primaryKey()
      .references(() => people.id, { onDelete: 'cascade' }),
    plan: text('plan', { enum: ['free', 'pro'] }).notNull(),
    state: text('state', { enum: ['none', 'active', 'cancelled', 'billing_retry', 'expired', 'pending'] }).notNull(),
    product: text('product'),
    nextProduct: text('next_product'),
    store: text('store'),
    sandbox: bool('sandbox').notNull().default(false),
    endsAt: text('ends_at'),
    graceEndsAt: text('grace_ends_at'),
    /** Subscribed before the founding date. Cleared when the plan ends, because Apple's price lock ends with it. */
    founder: bool('founder').notNull().default(false),
    checkedAt: text('checked_at').notNull(),
    /** The id at RevenueCat that the plan was last found under. */
    customerId: text('customer_id'),
  },
  (t) => [index('entitlements_ends').on(t.endsAt)],
);

/** Ids at RevenueCat of the nameless people who joined this one. A purchase made before signing in stays under its own. */
export const purchaseIds = sqliteTable(
  'purchase_ids',
  {
    customerId: text('customer_id').primaryKey(),
    personId: personId(),
    addedAt: text('added_at').notNull(),
  },
  (t) => [index('purchase_ids_person').on(t.personId)],
);

export const hookEvents = sqliteTable('hook_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  receivedAt: text('received_at').notNull(),
});

export const usage = sqliteTable(
  'usage',
  {
    personId: personId(),
    what: text('what', { enum: ['coach', 'photo', 'ai_micro_usd'] }).notNull(),
    period: text('period').notNull(),
    used: integer('used').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.personId, t.what, t.period] })],
);

export const counted = sqliteTable(
  'counted',
  { personId: personId(), id: text('id').notNull(), at: text('at').notNull() },
  (t) => [primaryKey({ columns: [t.personId, t.id] }), index('counted_at').on(t.at)],
);

export const spendDays = sqliteTable('spend_days', {
  day: text('day').primaryKey(),
  microUsd: integer('micro_usd').notNull().default(0),
});

export const counts = sqliteTable(
  'counts',
  {
    day: text('day').notNull(),
    name: text('name').notNull(),
    detail: text('detail').notNull().default(''),
    times: integer('times').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.name, t.detail] })],
);

export const coachTurns = sqliteTable(
  'coach_turns',
  {
    id: text('id').notNull(),
    personId: personId(),
    status: text('status', { enum: ['running', 'waiting', 'done', 'failed'] }).notNull(),
    /** Messages between two requests of one turn. Emptied when it ends. */
    state: text('state'),
    /** The events that were sent, for a safe resend. Emptied after 24 hours. */
    result: text('result'),
    route: text('route', { enum: ['full', 'light', 'rules'] }).notNull(),
    /** Tool names only */
    tools: text('tools'),
    calls: integer('calls').notNull().default(0),
    model: text('model').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    cachedTokens: integer('cached_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    firstMs: integer('first_ms'),
    totalMs: integer('total_ms'),
    stoppedBy: text('stopped_by'),
    startedAt: text('started_at').notNull(),
    touchedAt: text('touched_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.id] }), index('coach_turns_touched').on(t.touchedAt)],
);

export const coachRefusals = sqliteTable(
  'coach_refusals',
  {
    personId: personId(),
    /** Tool and the thing it would change, never the wording */ target: text('target').notNull(),
    reason: text('reason', { enum: ['person', 'rule', 'check'] }).notNull(),
    times: integer('times').notNull().default(1),
    lastAt: text('last_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.target] })],
);

export const decisionLog = sqliteTable(
  'decision_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }).notNull(),
    at: text('at').notNull(),
    decision: text('decision').notNull(),
    version: integer('version').notNull(),
    question: text('question').notNull(),
    model: text('model').notNull(),
    p: real('p'),
    value: text('value').notNull(),
    settledBy: text('settled_by', { enum: ['model', 'fallback'] }).notNull(),
    ms: integer('ms').notNull(),
    inputTokens: integer('input_tokens').notNull(),
    outcome: text('outcome', { enum: ['agreed', 'changed', 'refused'] }),
  },
  (t) => [index('decision_log_at').on(t.at), index('decision_log_name').on(t.decision, t.version, t.at)],
);

/** foods_fts, its search index, is a virtual table kept in step by triggers. Drizzle cannot describe it. */
export const foods = sqliteTable(
  'foods',
  {
    id: text('id').primaryKey(),
    source: text('source', { enum: ['usda', 'maker', 'chain'] }).notNull(),
    kind: text('kind', { enum: ['basic', 'brand', 'dish'] }).notNull(),
    name: text('name').notNull(),
    brand: text('brand'),
    /** Other words for it, separated by spaces */
    aka: text('aka'),
    barcode: text('barcode'),
    servingLabel: text('serving_label').notNull(),
    servingG: real('serving_g'),
    kcal: real('kcal').notNull(),
    proteinG: real('protein_g'),
    carbsG: real('carbs_g'),
    fatG: real('fat_g'),
    /** 0 when the calories and the macros do not agree: no check mark, and lower in the list */
    confirmed: bool('confirmed').notNull(),
    usual: real('usual').notNull().default(1),
    popularity: real('popularity').notNull().default(0),
    checkedAt: text('checked_at').notNull(),
  },
  (t) => [
    uniqueIndex('foods_barcode')
      .on(t.barcode)
      .where(sql`barcode IS NOT NULL`),
  ],
);

export const schema = {
  accounts,
  people,
  devices,
  entries,
  syncClock,
  records,
  versionFloors,
  consents,
  entitlements,
  purchaseIds,
  hookEvents,
  usage,
  counted,
  spendDays,
  coachTurns,
  coachRefusals,
  decisionLog,
  foods,
};
