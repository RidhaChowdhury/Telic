import AsyncStorage from '@react-native-async-storage/async-storage';

import type { FoodEntry, WorkoutSession } from '@/domain/log';
import { healthWrites } from '@/state/health';
import { EMPTY_LOG, logReducer, pendingChanges, type LogAction, type LogState, type Page } from '@/state/logStore';

import { loadWaiting } from '../waiting';
import { emptyPhone, keep, phone, quantity, WORKOUT } from './writable';

jest.mock('@kingstinct/react-native-healthkit', () => jest.requireActual('./writable').library);
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
jest.mock('@/state/LogContext', () => ({}));
jest.mock('@/data/health/write', () => jest.requireActual('../write.ios'));
jest.mock('@/native/healthWorkout', () => jest.requireActual('@/native/healthWorkout.ios'));

const AT = '2026-12-16T12:00:00.000Z';
const day = '2026-12-16';

/** The log and what writes it to Health, as when the app is open. */
function open(from: LogState = EMPTY_LOG) {
  let log = from;
  const dispatch = (a: LogAction) => {
    log = logReducer(log, a, AT);
  };
  const writes = healthWrites({
    current: () => log,
    putSession: (session) => {
      dispatch({ type: 'session/put', session });
      void writes.seen(log);
    },
  });
  return {
    writes,
    log: () => log,
    start: () => writes.seen(log),
    async do(...actions: LogAction[]) {
      actions.forEach(dispatch);
      await writes.seen(log);
    },
  };
}
const fresh = async (from?: LogState) => {
  const app = open(from);
  await app.start();
  return app;
};

const food = (id: string, quantityEaten = 1): FoodEntry => ({
  id,
  day,
  at: AT,
  meal: 'lunch',
  item: {
    key: 'oats',
    name: 'Oats',
    brand: null,
    servingLabel: '1 bowl',
    perServing: { kcal: 200, proteinG: null, carbsG: null, fatG: null },
    barcode: null,
  },
  quantity: quantityEaten,
  source: 'search',
});
const eat = (id: string, n?: number): LogAction => ({ type: 'food/add', entry: food(id, n) });
const drink = (id: string, ml = 250): LogAction => ({ type: 'water/add', entry: { id, day, at: AT, ml, vessel: null } });
const session = (more: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'r',
  kind: 'run',
  title: 'Run',
  day,
  startedAt: '2026-12-16T07:00:00.000Z',
  endedAt: '2026-12-16T08:00:00.000Z',
  exercises: [],
  run: { distanceKm: 10, durationSec: 3300 },
  mobility: null,
  notes: '',
  ...more,
});
const put = (s: WorkoutSession): LogAction => ({ type: 'session/put', session: s });
const page = (entries: { id: string; body: unknown }[], deleted: string[] = []) =>
  ({ entries: entries.map((e) => ({ ...e, updatedAt: AT, version: 1 })), deleted, cursor: '9' }) as unknown as Page;
const inHealth = (type: string) => phone.kept.filter((s) => s.type === quantity(type)).map((s) => s.quantity);
const workouts = () => phone.kept.filter((s) => s.type === WORKOUT);

beforeEach(async () => {
  emptyPhone();
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('food and water', () => {
  it('are written when they are logged, and taken out when they are taken out', async () => {
    const app = await fresh();
    await app.do(eat('a'), drink('d'));
    expect([inHealth('DietaryEnergyConsumed'), inHealth('DietaryWater')]).toEqual([[200], [250]]);
    await app.do({ type: 'food/remove', id: 'a' }, { type: 'water/remove', id: 'd' });
    expect(phone.kept).toEqual([]);
  });
  it('are changed when the entry changes', async () => {
    const app = await fresh();
    await app.do(eat('a'));
    await app.do({ type: 'food/remove', id: 'a' }, eat('a', 2));
    expect(inHealth('DietaryEnergyConsumed')).toEqual([400]);
  });
  it('are not written when the person did not allow it, and not later either', async () => {
    phone.otherwise = 'refused';
    const app = await fresh();
    await app.do(eat('a'));
    phone.otherwise = 'allowed';
    await app.do(drink('d'));
    expect([inHealth('DietaryEnergyConsumed'), inHealth('DietaryWater')]).toEqual([[], [250]]);
  });
  it('open no sheet of Apple by themselves', async () => {
    phone.otherwise = 'never asked';
    await (await fresh()).do(eat('a'), drink('d'));
    expect([phone.sheets, phone.writes]).toEqual([0, 0]);
  });
  it('from before Telic could write stay out, also when they change', async () => {
    const before = [eat('a'), drink('d')].reduce((s, a) => logReducer(s, a, AT), EMPTY_LOG);
    const app = await fresh(before);
    await app.do({ type: 'food/remove', id: 'a' }, eat('a', 3));
    expect(phone.kept).toEqual([]);
  });
});

describe('weight', () => {
  const weigh = (value: number, source = 'typed') => ({
    id: 'measure:m',
    body: { id: 'm', day, at: AT, kind: 'weight', value, source },
  });
  /** Until weigh-ins have a screen, the log holds one as a record of a kind it has no list for. */
  const typed = (s: LogState, value: number): LogState => ({
    ...s,
    loose: { 'measure:m': weigh(value).body },
    marks: {
      ...s.marks,
      'measure:m': { version: 0, editedAt: AT, dirty: true, deleted: false, refused: null },
    },
  });
  it('is written, changed and taken out', async () => {
    let log = EMPTY_LOG;
    const writes = healthWrites({ current: () => log, putSession: () => undefined });
    await writes.seen(log);
    await writes.seen((log = typed(EMPTY_LOG, 80)));
    expect(inHealth('BodyMass')).toEqual([80]);
    await writes.seen((log = typed(EMPTY_LOG, 81)));
    expect(inHealth('BodyMass')).toEqual([81]);
    await writes.seen((log = { ...log, loose: {} }));
    expect(inHealth('BodyMass')).toEqual([]);
  });
  it('that another phone wrote is not written here', async () => {
    const app = await fresh();
    await app.do({ type: 'pulled', page: page([weigh(80)]) });
    expect(phone.writes).toBe(0);
  });
});

describe('workouts', () => {
  it('are written once with their distance, and the session says so', async () => {
    const app = await fresh();
    await app.do(put(session()));
    expect(workouts()).toMatchObject([{ activity: 37, totals: { distance: 10_000 } }]);
    expect(app.log().sessions[0]!.health).toMatchObject({ status: 'saved', workoutId: workouts()[0]!.uuid });
    await app.writes.run();
    expect(phone.writes).toBe(1);
  });
  it('are not written while they are still going', async () => {
    const app = await fresh();
    await app.do(put(session({ endedAt: null })));
    expect(workouts()).toEqual([]);
    await app.do(put(session()));
    expect(workouts()).toHaveLength(1);
  });
  it('change with the session and go with it', async () => {
    const app = await fresh();
    await app.do(put(session()));
    await app.do(put({ ...app.log().sessions[0]!, startedAt: '2026-12-16T06:30:00.000Z' }));
    expect(workouts().map((w) => w.start.toISOString())).toEqual(['2026-12-16T06:30:00.000Z']);
    expect(app.log().sessions[0]!.health?.workoutId).toBe(workouts()[0]!.uuid);
    await app.do({ type: 'session/remove', id: 'r' });
    expect(workouts()).toEqual([]);
  });
  it('that a Watch recorded are not written a second time, changed or taken out', async () => {
    const [start, end] = [new Date('2026-12-16T07:01:00Z'), new Date('2026-12-16T08:00:00Z')];
    keep({ type: WORKOUT, quantity: 0, start, end, metadata: {}, activity: 37 }, 'Another app');
    const app = await fresh();
    await app.do(put(session()));
    // Its id came out of Health, and a session is backed up.
    expect(app.log().sessions[0]!.health).toMatchObject({ status: 'linked', workoutId: null });
    await app.do({ type: 'session/remove', id: 'r' });
    expect([workouts().length, phone.writes]).toEqual([1, 0]);
  });
  it('of lifting are left to the summary, which knows the energy', async () => {
    const app = await fresh();
    await app.do(put(session({ kind: 'lift', run: null })));
    expect(phone.writes).toBe(0);
  });
});

describe('never twice', () => {
  it('after a restart', async () => {
    const app = await fresh();
    await app.do(eat('a'), put(session()));
    const { writes } = phone;
    await fresh(app.log());
    expect(phone.writes).toBe(writes);
  });
  it('when the app was closed before it was written, it is written after the restart', async () => {
    const app = await fresh();
    phone.closesAt = 'save';
    await app.do(eat('a'));
    expect(phone.kept).toEqual([]);
    phone.locked = false;
    await fresh(app.log());
    expect(inHealth('DietaryEnergyConsumed')).toEqual([200]);
  });
  it('when the app was closed between taking the old one out and writing the new one, the new one still comes', async () => {
    const app = await fresh();
    await app.do(eat('a'), put(session()));
    phone.closesAt = 'delete';
    await app.do({ type: 'food/remove', id: 'a' }, eat('a', 2));
    expect(inHealth('DietaryEnergyConsumed')).toEqual([]);
    phone.locked = false;
    await fresh(app.log());
    expect([inHealth('DietaryEnergyConsumed'), workouts().length]).toEqual([[400], 1]);
  });
  it('after a restore on a new phone, whether its Health has them yet or not', async () => {
    const app = await fresh();
    await app.do(eat('a'), drink('d'), put(session()));
    const backup = page(pendingChanges(app.log()) as { id: string; body: unknown }[]);
    for (const kept of [phone.kept, []]) {
      Object.assign(phone, { kept, writes: 0 });
      await AsyncStorage.clear();
      const other = await fresh();
      await other.do({ type: 'restore', held: backup, at: AT });
      expect(other.log().food).toHaveLength(1);
      expect(other.log().sessions).toHaveLength(1);
      expect(phone.writes).toBe(0);
    }
  });
  it('and what is taken out on the new phone goes from its Health too', async () => {
    const app = await fresh();
    await app.do(eat('a'));
    const backup = page(pendingChanges(app.log()) as { id: string; body: unknown }[]);
    await AsyncStorage.clear();
    const other = await fresh();
    await other.do({ type: 'restore', held: backup, at: AT });
    await other.do({ type: 'food/remove', id: 'a' });
    expect(phone.kept).toEqual([]);
  });
});

it('keeps trying while the phone is locked, and does it when it opens', async () => {
  const app = await fresh();
  await app.do(eat('a'));
  phone.locked = true;
  await app.do({ type: 'food/remove', id: 'a' });
  expect(inHealth('DietaryEnergyConsumed')).toEqual([200]);
  phone.locked = false;
  await app.writes.run();
  expect(phone.kept).toEqual([]);
});

describe('with reading and saving both turned off', () => {
  const allow = (yes: boolean) => Object.assign(phone, { otherwise: yes ? 'allowed' : 'refused', readingOff: !yes });
  const ran: LogAction = put(session());
  it('what is taken out goes from Health once saving is allowed again', async () => {
    const app = await fresh();
    await app.do(drink('d'), eat('a'), ran);
    allow(false);
    await app.do({ type: 'water/remove', id: 'd' }, { type: 'food/remove', id: 'a' }, { type: 'session/remove', id: 'r' });
    // The app is closed when the person turns it on again in Settings.
    const later = await fresh(app.log());
    expect(phone.kept).toHaveLength(3);
    allow(true);
    await later.writes.run();
    expect(phone.kept).toEqual([]);
  });
  it('what is changed is changed there later too', async () => {
    const app = await fresh();
    await app.do(eat('a'), ran);
    allow(false);
    const saved = app.log().sessions[0]!;
    await app.do({ type: 'food/remove', id: 'a' }, eat('a', 2), put({ ...saved, startedAt: '2026-12-16T06:30:00.000Z' }));
    allow(true);
    await app.writes.run();
    expect(inHealth('DietaryEnergyConsumed')).toEqual([400]);
    expect(workouts().map((w) => w.start.toISOString())).toEqual(['2026-12-16T06:30:00.000Z']);
  });
  it('what never got there is not added later, and then nothing waits', async () => {
    allow(false);
    const app = await fresh();
    await app.do(eat('a'), eat('b'), ran);
    await app.do({ type: 'food/remove', id: 'a' }, eat('a', 2), { type: 'food/remove', id: 'b' });
    allow(true);
    await app.writes.run();
    expect(phone.kept).toEqual([]);
    expect(await loadWaiting()).toEqual({});
  });
});

it('a run that ends while the phone is locked is written when it opens', async () => {
  const app = await fresh();
  phone.locked = true;
  await app.do(put(session()));
  expect(workouts()).toEqual([]);
  phone.locked = false;
  await app.writes.run();
  expect(workouts()).toHaveLength(1);
  expect(app.log().sessions[0]!.health?.status).toBe('saved');
});

it('leaves Apple Health as it is when everything in Telic is deleted', async () => {
  const app = await fresh();
  await app.do(eat('a'));
  await app.do({ type: 'load', state: EMPTY_LOG });
  expect(inHealth('DietaryEnergyConsumed')).toEqual([200]);
});

it('writes the last of two quick changes', async () => {
  const app = await fresh();
  await Promise.all([app.do(eat('a')), app.do({ type: 'food/remove', id: 'a' }, eat('a', 3))]);
  await app.writes.run();
  expect(inHealth('DietaryEnergyConsumed')).toEqual([600]);
});
