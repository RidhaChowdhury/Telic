import { asc, inArray } from 'drizzle-orm';

import type { FoodEntry, RecoveryCheck, WorkoutSession } from '@/domain/log';
import { EMPTY_LOG, hydrate, type LogState } from '@/state/logStore';

import type { SyncDb } from './migrations';
import { foodEntries, kv, recoveryChecks, workoutSessions } from './schema';

/** LogState fields kept as single records in the kv table. */
const KV_KEYS = [
  'profile',
  'prefs',
  'routines',
  'programs',
  'customExercises',
  'lifting',
  'entitlement',
  'outbox',
  'received',
  'rev',
  'lastSyncAt',
  'water',
  'consents',
  'consentOutbox',
] as const;
type KvKey = (typeof KV_KEYS)[number];

/** True when nothing has been written yet, so a one-time import can run. */
export function isEmpty(db: SyncDb): boolean {
  return db.select({ key: kv.key }).from(kv).limit(1).all().length === 0;
}

/** Read the whole log back. Missing records fall back to defaults via hydrate. */
export function loadLog(db: SyncDb): LogState {
  const raw: Record<string, unknown> = {};
  for (const row of db.select().from(kv).all()) raw[row.key] = (row.value as { v: unknown }).v;
  raw.food = db
    .select({ body: foodEntries.body })
    .from(foodEntries)
    .orderBy(asc(foodEntries.at))
    .all()
    .map((r) => r.body);
  raw.sessions = db
    .select({ body: workoutSessions.body })
    .from(workoutSessions)
    .orderBy(asc(workoutSessions.startedAt))
    .all()
    .map((r) => r.body);
  raw.checks = db
    .select({ body: recoveryChecks.body })
    .from(recoveryChecks)
    .orderBy(asc(recoveryChecks.day))
    .all()
    .map((r) => r.body);
  return hydrate(raw);
}

/**
 * Write only what changed between two states, in one transaction. The reducer
 * keeps unchanged entries as the same objects, so a reference check is enough
 * to find edits. Pass EMPTY_LOG as prev to write a whole state.
 */
export function writeChanges(db: SyncDb, prev: LogState, next: LogState, now = Date.now()): void {
  if (prev === next) return;
  db.transaction((tx) => {
    for (const key of KV_KEYS) {
      if (prev[key] !== next[key] || prev === EMPTY_LOG) putKv(tx, key, next[key], now);
    }

    diff(prev.food, next.food, (f) => f.id, {
      put: (f: FoodEntry) =>
        tx
          .insert(foodEntries)
          .values({ id: f.id, day: f.day, at: f.at, body: f })
          .onConflictDoUpdate({ target: foodEntries.id, set: { day: f.day, at: f.at, body: f } })
          .run(),
      remove: (ids) => tx.delete(foodEntries).where(inArray(foodEntries.id, ids)).run(),
    });

    diff(prev.sessions, next.sessions, (s) => s.id, {
      put: (s: WorkoutSession) => {
        const cols = { day: s.day, startedAt: s.startedAt, endedAt: s.endedAt, body: s };
        tx.insert(workoutSessions)
          .values({ id: s.id, ...cols })
          .onConflictDoUpdate({ target: workoutSessions.id, set: cols })
          .run();
      },
      remove: (ids) => tx.delete(workoutSessions).where(inArray(workoutSessions.id, ids)).run(),
    });

    diff(prev.checks, next.checks, (c) => c.day, {
      put: (c: RecoveryCheck) =>
        tx
          .insert(recoveryChecks)
          .values({ day: c.day, body: c })
          .onConflictDoUpdate({ target: recoveryChecks.day, set: { body: c } })
          .run(),
      remove: (days) => tx.delete(recoveryChecks).where(inArray(recoveryChecks.day, days)).run(),
    });
  });
}

function putKv(db: SyncDb, key: KvKey, value: unknown, now: number) {
  // JSON columns can't hold a bare null, so wrap every value.
  const stored = { v: value };
  db.insert(kv)
    .values({ key, value: stored, updatedAt: now })
    .onConflictDoUpdate({ target: kv.key, set: { value: stored, updatedAt: now } })
    .run();
}

function diff<T>(
  prev: readonly T[],
  next: readonly T[],
  key: (t: T) => string,
  ops: { put: (t: T) => void; remove: (keys: string[]) => void },
) {
  const before = new Map(prev.map((t) => [key(t), t]));
  const nextKeys = new Set<string>();
  for (const t of next) {
    const k = key(t);
    nextKeys.add(k);
    if (before.get(k) !== t) ops.put(t);
  }
  const gone = [...before.keys()].filter((k) => !nextKeys.has(k));
  if (gone.length) ops.remove(gone);
}

/** For tests and debugging: how many rows each table holds. */
export function counts(db: SyncDb) {
  return {
    food: db.select({ id: foodEntries.id }).from(foodEntries).all().length,
    sessions: db.select({ id: workoutSessions.id }).from(workoutSessions).all().length,
    checks: db.select({ day: recoveryChecks.day }).from(recoveryChecks).all().length,
    kv: db.select({ key: kv.key }).from(kv).all().length,
  };
}
