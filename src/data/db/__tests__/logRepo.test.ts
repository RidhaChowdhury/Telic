import { readFileSync } from 'node:fs';

import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';

import type { FoodEntry, WorkoutSession } from '@/domain/log';
import { EMPTY_LOG, logReducer, pendingChanges, waterOn, type LogState } from '@/state/logStore';

import { isEmpty, loadLog, writeChanges } from '../logRepo';
import { MIGRATIONS, migrate, type SyncDb } from '../migrations';
import { schema } from '../schema';

const open = () => drizzle(new Database(':memory:'), { schema });
const updated = () => {
  const db = open();
  migrate(db);
  return db;
};

const food = (id: string, at: string): FoodEntry => ({
  id,
  day: at.slice(0, 10),
  at,
  meal: 'lunch',
  item: {
    key: `k-${id}`,
    name: `Food ${id}`,
    brand: null,
    servingLabel: '1 cup',
    perServing: { kcal: 200, proteinG: 10, carbsG: 20, fatG: 5 },
    barcode: null,
  },
  quantity: 1,
  source: 'quick',
});

const session = (id: string, endedAt: string | null, weights = [100]): WorkoutSession => ({
  id,
  kind: 'lift',
  title: 'Lifting',
  day: '2026-12-16',
  startedAt: '2026-12-16T18:00:00.000Z',
  endedAt,
  exercises: [{ name: 'Squat', sets: weights.map((weightKg) => ({ weightKg, reps: 5, done: true })) }],
  run: null,
  mobility: null,
  notes: '',
});

const NOW = '2026-12-16T20:00:00.000Z';
const run = (s: LogState, ...actions: Parameters<typeof logReducer>[1][]) => actions.reduce((x, a) => logReducer(x, a, NOW), s);
/** What a start of the app reads. The count of changes begins anew with each. */
const kept = (s: LogState): LogState => ({
  ...s,
  rev: 0,
  consentOutbox: Object.fromEntries(Object.keys(s.consentOutbox).map((k) => [k, 0])),
});
const rows = (db: SyncDb) =>
  db.all<{ id: string; deleted: number }>(sql`SELECT kind || ':' || id AS id, deleted FROM records ORDER BY kind, id`);

describe('migrations', () => {
  it('records the version, and is safe to rerun', () => {
    const db = open();
    expect(migrate(db)).toBe(MIGRATIONS.length);
    expect(migrate(db)).toBe(MIGRATIONS.length);
    expect(db.get<{ user_version: number }>(sql`PRAGMA user_version`)?.user_version).toBe(MIGRATIONS.length);
  });
});

/** The database of a phone with the last build, from the acceptance tests: they check each record, these check what they leave out. */
function lastBuild(edit = '') {
  const file = new Database(':memory:');
  file.exec(readFileSync('tests/acceptance/data/phone-v1.sql', 'utf8') + edit);
  return { file, db: drizzle(file, { schema }) };
}

describe('the update of a phone with the last build', () => {
  it('leaves everything as it was when it stops halfway, and works the next time', () => {
    const { file, db } = lastBuild();
    const dump = () => file.serialize().toString('hex');
    const before = dump();
    const pages = file.pragma('page_count', { simple: true }) as number;
    // Room for a part of it only, as on a phone that runs out of space on the way.
    file.pragma(`max_page_count = ${pages + 12}`);
    expect(() => migrate(db)).toThrow('Failed to run the query');
    expect(dump()).toBe(before);
    file.pragma('max_page_count = 100000');
    expect(migrate(db)).toBe(MIGRATIONS.length);
    expect(loadLog(db).food.length).toBeGreaterThan(0);
  });

  it('gives what it held to a start of the app, and that start changes nothing', () => {
    const { file, db } = lastBuild();
    migrate(db);
    const log = loadLog(db);
    expect(log.sessions.flatMap((s) => s.exercises.flatMap((e) => e.sets))).toHaveLength(14);
    const before = file.serialize().toString('hex');
    writeChanges(db, log, log);
    expect(file.serialize().toString('hex')).toBe(before);
  });
});

describe('logRepo', () => {
  it('saves every field there is, so a new one is not forgotten on the next start', () => {
    const db = updated();
    const mark = { version: 3, editedAt: NOW, dirty: true, deleted: false, refused: 'too_large' };
    const body = { id: 's1.x0.0', sessionId: 's1', exerciseKey: 'x0', order: 0, weightKg: 5, reps: 5, done: true };
    const full = {
      ...EMPTY_LOG,
      prefs: { ...EMPTY_LOG.prefs, onMissedFood: 'let-go' },
      marks: { prefs: mark, 'set:s1.x0.0': mark, 'setting:units': mark, 'food:gone': { ...mark, deleted: true } },
      loose: { 'set:s1.x0.0': body, 'setting:units': { value: 'lb' } },
      bases: { prefs: EMPTY_LOG.prefs },
      cursor: '41',
      lastSyncAt: '2026-12-16T12:00:00.000Z',
      consents: { food: { granted: true, at: '2026-12-16T12:00:00.000Z', wording: 'x' } },
      consentOutbox: { food: 0 },
      entitlement: 'pro',
    } as const satisfies LogState;
    writeChanges(db, EMPTY_LOG, full);
    expect(loadLog(db)).toEqual(full);
  });

  it('round-trips a full log', () => {
    const db = updated();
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
    expect(loadLog(db)).toEqual(kept(state));
  });

  it('takes more records at once than one statement can hold', () => {
    const db = updated();
    const many = Array.from({ length: 300 }, (_, i) => session(`s${i}`, NOW, [60, 80, 100]));
    const state = run(EMPTY_LOG, { type: 'bulk', add: { sessions: many } });
    writeChanges(db, EMPTY_LOG, state);
    expect(rows(db)).toHaveLength(1200);
    expect(loadLog(db).sessions.every((s) => s.exercises[0]!.sets.length === 3)).toBe(true);
  });

  it('opens a log saved before lifting programs existed', () => {
    const { db } = lastBuild("DELETE FROM kv WHERE key IN ('routines', 'programs', 'customExercises', 'lifting');");
    migrate(db);
    const log = loadLog(db);
    expect(log.sessions.length).toBeGreaterThan(0);
    expect([log.routines, log.programs, log.customExercises]).toEqual([[], [], []]);
    expect(log.lifting).toEqual(EMPTY_LOG.lifting);
    // The next save must not lose anything either.
    writeChanges(db, log, logReducer(log, { type: 'lifting', patch: { askEffort: false } }, NOW));
    expect(loadLog(db).lifting.askEffort).toBe(false);
    expect(loadLog(db).sessions).toEqual(log.sessions);
  });

  it('writes adds, edits and removals since the last state', () => {
    const db = updated();
    const first = run(
      EMPTY_LOG,
      { type: 'food/add', entry: food('a', '2026-12-16T12:00:00.000Z') },
      { type: 'food/add', entry: food('b', '2026-12-16T13:00:00.000Z') },
      { type: 'session/put', session: session('s1', null) },
      { type: 'session/put', session: session('s2', null, [60, 70]) },
    );
    writeChanges(db, EMPTY_LOG, first);

    const second = run(
      first,
      { type: 'food/remove', id: 'a' },
      { type: 'food/add', entry: food('c', '2026-12-16T14:00:00.000Z') },
      { type: 'session/put', session: session('s1', '2026-12-16T19:00:00.000Z') },
      { type: 'session/remove', id: 's2' },
      { type: 'synced', at: '2026-12-16T20:00:00.000Z' },
    );
    writeChanges(db, first, second);

    const back = loadLog(db);
    expect(back).toEqual(kept(second));
    expect(back.food.map((f) => f.id)).toEqual(['b', 'c']);
    expect(back.sessions[0]?.endedAt).toBe('2026-12-16T19:00:00.000Z');
    // What was removed keeps its id until the server knows. A workout takes its sets along.
    expect(rows(db)).toEqual([
      { id: 'food:a', deleted: 1 },
      { id: 'food:b', deleted: 0 },
      { id: 'food:c', deleted: 0 },
      { id: 'session:s1', deleted: 0 },
      { id: 'session:s2', deleted: 1 },
      { id: 'set:s1.x0.0', deleted: 0 },
    ]);
  });

  it('keeps water counted by an older build, also after the next check is saved', () => {
    const day = '2026-12-16';
    const body = JSON.stringify({ day, viewedAt: null, feel: 4, waterMl: 750 });
    const { db } = lastBuild(`DELETE FROM recovery_checks; INSERT INTO recovery_checks VALUES ('${day}', '${body}');`);
    migrate(db);
    const saved = loadLog(db);
    writeChanges(db, saved, run(saved, { type: 'check/put', check: { day, viewedAt: null, feel: 5, waterMl: 0 } }));
    const back = loadLog(db);
    expect(waterOn(back, day)).toBe(750);
    expect(back.checks).toEqual([{ day, viewedAt: null, feel: 5, waterMl: 0 }]);
  });

  it('keeps null values such as lastSyncAt', () => {
    const db = updated();
    writeChanges(db, EMPTY_LOG, { ...EMPTY_LOG });
    expect(loadLog(db).lastSyncAt).toBeNull();
  });

  it('writes nothing for a record saved again as it was', () => {
    const state = run(EMPTY_LOG, { type: 'session/put', session: session('s1', null) });
    const again = run(state, { type: 'session/put', session: state.sessions[0]! });
    expect(again.marks).toEqual(state.marks);
    expect(pendingChanges(again).map((c) => c.id)).toEqual(['session:s1', 'set:s1.x0.0']);
  });
});
