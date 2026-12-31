import { readFileSync } from 'node:fs';

import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';

import type { FoodEntry, WorkoutSession } from '@/domain/log';
import { EMPTY_LOG, logReducer, pendingChanges, waterOn, type LogState } from '@/state/logStore';

import { openLog, update } from '../damaged';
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

describe('what was removed before the update and not sent yet', () => {
  it.each(['food', 'water', 'session', 'routine', 'program', 'exercise'])('%s: the server still hears of it', (kind) => {
    const { db } = lastBuild(`INSERT OR REPLACE INTO kv VALUES ('outbox', '{"v":{"${kind}:gone":19}}', 1797372600000);`);
    migrate(db);
    expect(loadLog(db).marks[`${kind}:gone`]).toMatchObject({
      deleted: true,
      dirty: true,
      version: 0,
      editedAt: new Date(1797372600000).toISOString(),
    });
  });
});

/** Cut off in the middle, as a file is that was not written to its end. */
describe('one damaged row', () => {
  const HALF = '{"id":"half';
  const counts = (log: LogState) =>
    [log.food, log.water, log.sessions, log.checks, log.routines, log.programs, log.customExercises].map((x) => x.length);
  const aside = (db: SyncDb) =>
    (
      JSON.parse(db.get<{ value: string }>(sql`SELECT value FROM kv WHERE key = 'damaged'`)!.value) as {
        v: { what: string; body: string }[];
      }
    ).v;
  const opened = (edit = '') => {
    const { db } = lastBuild(edit);
    update(db);
    return { db, log: openLog(db) };
  };

  it.each([
    ['a food', `UPDATE food_entries SET body = '${HALF}' WHERE id = 'f-oats'`, 0, 1, 'food:f-oats'],
    ['a workout', `UPDATE workout_sessions SET body = '${HALF}' WHERE id = 's-run'`, 2, 1, 'session:s-run'],
    ['a check', `UPDATE recovery_checks SET body = '${HALF}' WHERE day = (SELECT min(day) FROM recovery_checks)`, 3, 1, 'check:'],
    ['the drinks', `INSERT OR REPLACE INTO kv VALUES ('water', '${HALF}', 0)`, 1, 'all', 'water'],
    ['the routines', `INSERT OR REPLACE INTO kv VALUES ('routines', '${HALF}', 0)`, 4, 'all', 'routines'],
  ] as const)('of the last build, %s, is set aside, and everything else opens', (_, damage, list, missing, what) => {
    const before = counts(opened().log);
    const { db, log } = opened(`${damage};`);
    // A check of the last build can hold water of its own, which goes with it.
    const lost = counts(log).map((n, i) => (i === 1 && list === 3 ? 0 : before[i]! - n));
    expect(lost).toEqual(before.map((n, i) => (i !== list ? 0 : missing === 'all' ? n : missing)));
    // Kept as it was, in case it can be mended, and found once.
    expect(aside(db)).toEqual([{ what: expect.stringContaining(what), body: HALF }]);
    expect(openLog(db)).toEqual(log);
    expect(aside(db)).toHaveLength(1);
  });

  it.each(['profile', 'prefs', 'lifting', 'outbox', 'received', 'rev', 'lastSyncAt', 'consents', 'consentOutbox', 'entitlement'])(
    'of what the last build kept once, %s, loses no record',
    (key) => {
      const { log } = opened(`INSERT OR REPLACE INTO kv VALUES ('${key}', '${HALF}', 0);`);
      expect(counts(log)).toEqual(counts(opened().log));
    },
  );

  it('an answer about backup is sent again when nobody can say whether it was', () => {
    const no = '{"v":{"food":{"granted":false,"at":"2026-12-16T10:00:00.000Z","wording":"w"}}}';
    const { log } = opened(`INSERT OR REPLACE INTO kv VALUES ('consents', '${no}', 0), ('consentOutbox', '${HALF}', 0);`);
    expect(log.consents.food?.granted).toBe(false);
    expect(Object.keys(log.consentOutbox)).toEqual(['food']);
  });

  it('of this build is set aside too, and what the server has of it comes back', () => {
    const db = updated();
    const state = {
      ...run(
        EMPTY_LOG,
        { type: 'food/add', entry: food('a', '2026-12-16T12:00:00.000Z') },
        { type: 'food/add', entry: food('b', '2026-12-16T13:00:00.000Z') },
        { type: 'session/put', session: session('s1', null) },
      ),
      cursor: '41',
    };
    writeChanges(db, EMPTY_LOG, state);
    expect(openLog(db).cursor).toBe('41');
    db.run(sql`UPDATE records SET body = '{"id":' WHERE id = 'a'`);
    db.run(sql`UPDATE records SET body = '{"id":"s1"}' WHERE id = 's1'`);
    db.run(sql`UPDATE kv SET value = '{"v' WHERE key = 'bases'`);
    const log = openLog(db);
    expect([log.food.map((f) => f.id), log.sessions]).toEqual([['b'], []]);
    expect(aside(db).map((x) => x.what)).toEqual(['food:a', 'session:s1', 'bases']);
    // Read from the start: the server names what it held long ago only then.
    expect(log.cursor).toBeNull();
    const page = {
      entries: [{ id: 'food:a', body: state.food.find((f) => f.id === 'a'), updatedAt: NOW, version: 1 }],
      deleted: [],
      cursor: '41',
    };
    const again = logReducer(log, { type: 'pulled', page }, NOW);
    writeChanges(db, log, again);
    expect(
      loadLog(db)
        .food.map((f) => f.id)
        .sort(),
    ).toEqual(['a', 'b']);
  });

  it('is not looked for when something else is wrong', () => {
    const { file, db } = lastBuild();
    file.pragma(`max_page_count = ${(file.pragma('page_count', { simple: true }) as number) + 12}`);
    expect(() => update(db)).toThrow('Failed to run the query');
    expect(file.prepare("SELECT count(*) FROM kv WHERE key = 'damaged'").pluck().get()).toBe(0);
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
