import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';

import type { FoodEntry, WorkoutSession } from '@/domain/log';
import { carryWater, EMPTY_LOG, logReducer, waterOn, type LogState } from '@/state/logStore';

import { counts, isEmpty, loadLog, writeChanges } from '../logRepo';
import { MIGRATIONS, migrate } from '../migrations';
import { schema } from '../schema';

const open = () => drizzle(new Database(':memory:'), { schema });

const food0 = { perServing: { kcal: 200, proteinG: 10, carbsG: 20, fatG: 5 } as FoodEntry['item']['perServing'] };

const food = (id: string, at: string): FoodEntry => ({
  id,
  day: at.slice(0, 10),
  at,
  meal: 'lunch',
  item: { key: `k-${id}`, name: `Food ${id}`, brand: null, servingLabel: '1 cup', perServing: food0.perServing, barcode: null },
  quantity: 1,
  source: 'quick',
});

const session = (id: string, endedAt: string | null): WorkoutSession => ({
  id,
  kind: 'lift',
  title: 'Lifting',
  day: '2026-12-16',
  startedAt: '2026-12-16T18:00:00.000Z',
  endedAt,
  exercises: [{ name: 'Squat', sets: [{ weightKg: 100, reps: 5, done: true }] }],
  run: null,
  mobility: null,
  notes: '',
});

const run = (s: LogState, ...actions: Parameters<typeof logReducer>[1][]) => actions.reduce(logReducer, s);

describe('migrations', () => {
  it('creates the tables and records the version, and is safe to rerun', () => {
    const db = open();
    expect(migrate(db)).toBe(MIGRATIONS.length);
    expect(migrate(db)).toBe(MIGRATIONS.length);
    const tables = db
      .all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
      .map((r) => r.name);
    expect(tables).toEqual(['food_entries', 'kv', 'recovery_checks', 'workout_sessions']);
    expect(db.get<{ user_version: number }>(sql`PRAGMA user_version`)?.user_version).toBe(MIGRATIONS.length);
  });
});

describe('logRepo', () => {
  it('saves every field there is, so a new one is not forgotten on the next start', () => {
    const db = open();
    migrate(db);
    const marked = {
      ...EMPTY_LOG,
      outbox: { prefs: 3 },
      received: { profile: true },
      rev: 7,
      lastSyncAt: '2026-12-16T12:00:00.000Z',
      consents: { food: { granted: true, at: '2026-12-16T12:00:00.000Z', wording: 'x' } },
      consentOutbox: { food: 2 },
      entitlement: 'pro',
    } as const satisfies LogState;
    writeChanges(db, EMPTY_LOG, marked);
    expect(loadLog(db)).toEqual(marked);
  });

  it('round-trips a full log', () => {
    const db = open();
    migrate(db);
    expect(isEmpty(db)).toBe(true);
    const state = run(
      EMPTY_LOG,
      { type: 'profile', patch: { heightCm: 180 } },
      { type: 'food/add', entry: food('a', '2026-12-16T12:00:00.000Z') },
      { type: 'food/add', entry: food('b', '2026-12-16T19:00:00.000Z') },
      { type: 'session/put', session: session('s1', null) },
      { type: 'check/put', check: { day: '2026-12-16', viewedAt: null, feel: 4, waterMl: 500 } },
      { type: 'entitlement', value: 'pro' },
      { type: 'water/add', entry: { id: 'w1', day: '2026-12-16', at: '2026-12-16T12:00:00.000Z', ml: 473.176, vessel: null } },
      { type: 'consent', kinds: ['food'], granted: true, at: '2026-12-16T12:00:00.000Z', wording: '2026-12-30' },
    );
    writeChanges(db, EMPTY_LOG, state);
    expect(isEmpty(db)).toBe(false);
    expect(loadLog(db)).toEqual(state);
  });

  it('opens a log saved before lifting programs existed', () => {
    const db = open();
    migrate(db);
    writeChanges(db, EMPTY_LOG, run(EMPTY_LOG, { type: 'session/put', session: session('old', '2026-12-16T19:00:00.000Z') }));
    db.run(sql`delete from kv where key in ('routines', 'programs', 'customExercises', 'lifting')`);
    const log = loadLog(db);
    expect(log.sessions).toHaveLength(1);
    expect([log.routines, log.programs, log.customExercises]).toEqual([[], [], []]);
    expect(log.lifting).toEqual(EMPTY_LOG.lifting);
    // The next save must not lose anything either.
    writeChanges(db, log, logReducer(log, { type: 'lifting', patch: { askEffort: false } }));
    expect(loadLog(db).lifting.askEffort).toBe(false);
    expect(loadLog(db).sessions).toHaveLength(1);
  });

  it('writes adds, edits and removals since the last state', () => {
    const db = open();
    migrate(db);
    const first = run(
      EMPTY_LOG,
      { type: 'food/add', entry: food('a', '2026-12-16T12:00:00.000Z') },
      { type: 'food/add', entry: food('b', '2026-12-16T13:00:00.000Z') },
      { type: 'session/put', session: session('s1', null) },
    );
    writeChanges(db, EMPTY_LOG, first);

    const second = run(
      first,
      { type: 'food/remove', id: 'a' },
      { type: 'food/add', entry: food('c', '2026-12-16T14:00:00.000Z') },
      { type: 'session/put', session: session('s1', '2026-12-16T19:00:00.000Z') },
      { type: 'synced', sent: {}, at: '2026-12-16T20:00:00.000Z' },
    );
    writeChanges(db, first, second);

    const back = loadLog(db);
    expect(back).toEqual(second);
    expect(back.food.map((f) => f.id)).toEqual(['b', 'c']);
    expect(back.sessions[0]?.endedAt).toBe('2026-12-16T19:00:00.000Z');
    expect(counts(db)).toMatchObject({ food: 2, sessions: 1, checks: 0 });
  });

  it('keeps water counted by an older build, also after the next check is saved', () => {
    const db = open();
    migrate(db);
    const day = '2026-12-16';
    writeChanges(db, EMPTY_LOG, run(EMPTY_LOG, { type: 'check/put', check: { day, viewedAt: null, feel: 4, waterMl: 750 } }));
    const saved = loadLog(db);
    const next = logReducer(carryWater(saved), { type: 'check/put', check: { day, viewedAt: null, feel: 5, waterMl: 0 } });
    writeChanges(db, saved, next);
    const back = carryWater(loadLog(db));
    expect(waterOn(back, day)).toBe(750);
    expect(back.checks).toEqual([{ day, viewedAt: null, feel: 5, waterMl: 0 }]);
  });

  it('keeps null values such as lastSyncAt', () => {
    const db = open();
    migrate(db);
    writeChanges(db, EMPTY_LOG, { ...EMPTY_LOG });
    expect(loadLog(db).lastSyncAt).toBeNull();
  });
});
