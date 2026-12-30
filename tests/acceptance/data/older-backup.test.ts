import { createHash } from 'node:crypto';

import { newD1, type TestD1 } from './d1';
import { readAsLastBuild, readAsNewBuild, withoutSetIds } from './last-build';
import { phoneWith, stopTheClock, type Phone } from './server';
import { at } from './two-phones';

/**
 * People have a backup before this server goes live. The server before it wrote to `entries` alone. Migration 0002 made
 * one copy of that in `records`, workouts whole with their sets inside, and nothing keeps the copy up to date. All of the
 * backup must come back, to the last build and to a newer one.
 *
 * One person, two phones. The rows are put in as they stand on the live server: some before migration 0002, some after
 * it. Then the later migrations run.
 */
const PERSON = 'person-1';
const OLD = { device: 'phone-old', token: 'a'.repeat(64) };
const UPDATED = { device: 'phone-updated', token: 'b'.repeat(64) };

const HEAD = {
  id: 'w1',
  kind: 'lift',
  title: 'Legs',
  day: '2026-12-29',
  startedAt: '2026-12-29T07:00:00.000Z',
  endedAt: '2026-12-29T07:50:00.000Z',
  run: null,
  mobility: null,
  notes: 'Felt good',
};
const WARM_UP = { weightKg: 60, reps: 5, done: true, kind: 'warmup' };
const TOP = { weightKg: 102.5, reps: 6, done: true, rir: 1.5 };
/** Typed in by name, without a plan, so its place in the workout, the first, names its sets. */
const WORKOUT = { ...HEAD, exercises: [{ name: 'Sandbag squat', sets: [WARM_UP, TOP] }] };
const RECORDS = {
  'session:w1': { ...HEAD, exercises: [{ key: 'x0', name: 'Sandbag squat' }] },
  'set:w1.x0.0': { ...WARM_UP, id: 'w1.x0.0', sessionId: 'w1', exerciseKey: 'x0', order: 0 },
  'set:w1.x0.1': { ...TOP, id: 'w1.x0.1', sessionId: 'w1', exerciseKey: 'x0', order: 1 },
};
const drink = (id: string, ml: number) => ({ id, day: '2026-12-30', at: at('07:00'), ml, vessel: null });

let db: TestD1;
let migrate: (last?: string) => void;
let old: Phone;
let updated: Phone;

beforeEach(() => {
  stopTheClock();
  ({ db, migrate } = newD1());
  migrate('0001');
  const since = '2026-12-01T08:00:00.000Z';
  db.rows("INSERT INTO accounts (id, apple_sub, created_at) VALUES (?, '000000.test', ?)", PERSON, since);
  for (const { device, token } of [OLD, UPDATED]) {
    // The server keeps the SHA-256 of a token, never the token.
    const hash = createHash('sha256').update(token).digest('hex');
    db.rows('INSERT INTO devices (id, token_hash, account_id, created_at) VALUES (?, ?, ?, ?)', device, hash, PERSON, since);
  }
  old = phoneWith(db, OLD.token);
  updated = phoneWith(db, UPDATED.token);
});
afterEach(() => {
  jest.useRealTimers();
});

/** What the server before this one keeps when a phone sends a record. Null: the person removed it. */
const kept = (id: string, body: object | null, clock: string, device = OLD.device) =>
  db.rows(
    `INSERT INTO entries (device_id, id, kind, body, deleted, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (device_id, id) DO UPDATE SET body = excluded.body, deleted = excluded.deleted, updated_at = excluded.updated_at`,
    device,
    id,
    id.split(':')[0],
    body && JSON.stringify(body),
    body ? 0 : 1,
    at(clock),
  );

describe('a workout in a backup from before', () => {
  it.each([
    ['sent before migration 0002, so there is a copy of it', true],
    ['sent after it, so there is no copy', false],
  ])('[DATA-008] %s, is whole to the last build, and a session and its sets to a newer one', async (_, before) => {
    if (before) kept('session:w1', WORKOUT, '06:00');
    migrate('0002');
    if (!before) kept('session:w1', WORKOUT, '06:00');
    migrate();
    expect(withoutSetIds((await readAsLastBuild(old)).bodies['session:w1'])).toEqual(WORKOUT);
    expect((await readAsNewBuild(updated)).bodies).toEqual(RECORDS);
  });
});

describe('the other records in a backup from before', () => {
  const both = async () => [(await readAsLastBuild(old)).bodies, (await readAsNewBuild(updated)).bodies];
  const removed = async () => [(await readAsLastBuild(old)).deleted, (await readAsNewBuild(updated)).deleted];

  it('[DATA-008] all come back, whichever phone sent them and whenever that was', async () => {
    kept('water:d1', drink('d1', 100), '05:00');
    kept('water:d2', drink('d2', 200), '05:10', UPDATED.device);
    migrate('0002');
    kept('water:d3', drink('d3', 300), '06:00');
    kept('water:d4', drink('d4', 400), '06:10', UPDATED.device);
    migrate();
    const all = {
      'water:d1': drink('d1', 100),
      'water:d2': drink('d2', 200),
      'water:d3': drink('d3', 300),
      'water:d4': drink('d4', 400),
    };
    expect(await both()).toEqual([all, all]);
  });

  it('[DATA-009] one changed since migration 0002 comes back as it was last sent', async () => {
    kept('water:d1', drink('d1', 100), '05:00');
    migrate('0002');
    kept('water:d1', drink('d1', 150), '06:00');
    migrate();
    expect(await both()).toEqual([{ 'water:d1': drink('d1', 150) }, { 'water:d1': drink('d1', 150) }]);
  });

  it('[DATA-009] one sent by both phones comes back as the later of the two', async () => {
    migrate('0002');
    kept('water:d1', drink('d1', 250), '06:30', UPDATED.device);
    kept('water:d1', drink('d1', 100), '06:00');
    migrate();
    expect(await both()).toEqual([{ 'water:d1': drink('d1', 250) }, { 'water:d1': drink('d1', 250) }]);
  });

  it('[DATA-009] one removed since migration 0002 stays removed, and both builds are told', async () => {
    kept('water:d1', drink('d1', 100), '05:00');
    kept('water:d2', drink('d2', 200), '05:00');
    migrate('0002');
    kept('water:d1', null, '06:00');
    migrate();
    expect(await both()).toEqual([{ 'water:d2': drink('d2', 200) }, { 'water:d2': drink('d2', 200) }]);
    expect(await removed()).toEqual([['water:d1'], ['water:d1']]);
  });

  it('[DATA-009] one with a later edit in `records` keeps that edit', async () => {
    kept('water:d1', drink('d1', 100), '05:00');
    migrate('0002');
    db.rows('UPDATE sync_clock SET seq = 2');
    db.rows(
      'UPDATE records SET body = ?1, version = 2, seq = 2, edited_at = ?2, received_at = ?2',
      JSON.stringify(drink('d1', 750)),
      at('08:00'),
    );
    migrate();
    expect(await both()).toEqual([{ 'water:d1': drink('d1', 750) }, { 'water:d1': drink('d1', 750) }]);
  });

  it('[DATA-009] one removed later in `records` is not brought back', async () => {
    kept('water:d1', drink('d1', 100), '05:00');
    migrate('0002');
    db.rows('UPDATE sync_clock SET seq = 2');
    db.rows('UPDATE records SET body = NULL, deleted = 1, version = 2, seq = 2, edited_at = ?1, received_at = ?1', at('08:00'));
    migrate();
    expect(await both()).toEqual([{}, {}]);
    expect(await removed()).toEqual([['water:d1'], ['water:d1']]);
  });
});
