import { emptyD1, type TestD1 } from './d1';
import { readAsLastBuild, readAsNewBuild, sendAsLastBuild, withoutSetIds } from './last-build';
import { stopTheClock, type Phone } from './server';
import { at, edit, push, removal, twoPhones } from './two-phones';

/**
 * The last build stays on phones for months, and the server still takes what it sends and gives it back in the same
 * form (ARCHITECTURE sections 4 and 9, `inUse` in records.ts). It sends a workout whole, with the sets inside it and
 * without ids for them. A newer build reads the same workout as one session and a record for each set (sessionParts.ts).
 *
 * One person, two phones: `old` has the last build, `updated` has release 1.
 */
const plan = (key: string, name: string, lowerBody: boolean) => ({
  key,
  exerciseId: key,
  name,
  liftType: 'compound',
  equipment: 'barbell',
  lowerBody,
  sets: 3,
  repMin: 6,
  repMax: 8,
  stepKg: null,
  restSec: null,
  warmups: 1,
  superset: null,
});
const SQUAT = { name: 'Back squat', exerciseId: 'squat', plan: plan('squat', 'Back squat', true), note: 'Belt on the last one' };
const WARM_UP = { weightKg: 60, reps: 5, done: true, kind: 'warmup' };
const TOP = { weightKg: 102.5, reps: 6, done: true, rir: 1.5 };
const DROP = { weightKg: 100, reps: 8, done: true, rir: null, style: 'drop', drop: { weightKg: 70, reps: 9 } };
/** Skipped, so it has no sets. */
const BENCH = { name: 'Bench press', exerciseId: 'bench', plan: plan('bench', 'Bench press', false), skipped: true };
/** Typed in by name, so it has no plan. Its place in the workout, the third, names its sets. */
const CARRY = { name: 'Sandbag carry' };
const CARRIED = { weightKg: null, reps: 40, done: false };

const HEAD = {
  id: 'w1',
  kind: 'lift',
  title: 'Legs, heavy',
  day: '2026-12-30',
  startedAt: at('07:00'),
  endedAt: at('07:50'),
  run: null,
  mobility: null,
  notes: 'Felt good',
  program: { programId: null, routineId: 'legs', dayIndex: null, week: null, deload: false },
  rest: null,
  lastSet: { exercise: 0, set: 2 },
};
const withSquats = (...sets: object[]) => ({
  ...HEAD,
  exercises: [
    { ...SQUAT, sets },
    { ...BENCH, sets: [] },
    { ...CARRY, sets: [CARRIED] },
  ],
});
const WORKOUT = withSquats(WARM_UP, TOP, DROP);

const setOf = (key: string, order: number, set: object) => ({
  ...set,
  id: `w1.${key}.${order}`,
  sessionId: 'w1',
  exerciseKey: key,
  order,
});
/** The same workout, as the contract keeps it. */
const RECORDS = {
  'session:w1': {
    ...HEAD,
    exercises: [
      { key: 'squat', ...SQUAT },
      { key: 'bench', ...BENCH },
      { key: 'x2', ...CARRY },
    ],
  },
  'set:w1.squat.0': setOf('squat', 0, WARM_UP),
  'set:w1.squat.1': setOf('squat', 1, TOP),
  'set:w1.squat.2': setOf('squat', 2, DROP),
  'set:w1.x2.0': setOf('x2', 0, CARRIED),
};

let db: TestD1;
let old: Phone;
let updated: Phone;

beforeEach(async () => {
  stopTheClock();
  db = emptyD1();
  ({ first: old, second: updated } = await twoPhones(db));
  for (const kind of ['training', 'food', 'recovery', 'body'] as const) await old.answer(kind, true, at('07:00'));
});
afterEach(() => {
  jest.useRealTimers();
});

const laterAt = (clock: string) => jest.setSystemTime(new Date(at(clock)));
const wholeWorkout = async (phone: Phone) => withoutSetIds((await readAsLastBuild(phone)).bodies['session:w1']);

describe('a whole workout from the last build', () => {
  it('[DATA-009] is taken, with its sets inside it and no edit time', async () => {
    const answer = await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    expect(answer.accepted).toContain('session:w1');
    expect(answer.invalid).toEqual([]);
  });

  it('[DATA-008] comes back to that build whole, with every set and every field', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    expect(await wholeWorkout(old)).toEqual(WORKOUT);
  });

  it('[DATA-009] is one session and a record for each set to a newer build', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    expect((await readAsNewBuild(updated)).bodies).toEqual(RECORDS);
  });

  it.each([
    ['a run', { kind: 'run', exercises: [], run: { distanceKm: 5.2, durationSec: null } }],
    ['mobility', { kind: 'mobility', exercises: [], mobility: { routineId: 'hips', done: [0, 2] } }],
    ['a workout with no lifts yet', { endedAt: null, exercises: [] }],
    [
      'a workout under way, resting',
      {
        ...WORKOUT,
        endedAt: null,
        rest: { startedAt: at('17:59'), endsAt: at('18:02'), afterExercise: 0, afterSet: 1 },
        upNext: 'bench',
      },
    ],
  ])('[DATA-008] %s comes back as it was sent', async (_, parts) => {
    const sent = { ...HEAD, ...parts };
    const answer = await sendAsLastBuild(old, { 'session:w1': sent });
    expect(answer.invalid).toEqual([]);
    expect(await wholeWorkout(old)).toEqual(sent);
  });

  it('[DATA-009] with one set that is not one is handed back under its own id, and no half of it is kept', async () => {
    const broken = withSquats(WARM_UP, { ...TOP, weightKg: 'heavy' });
    const answer = await sendAsLastBuild(old, { 'session:w1': broken });
    expect(answer.accepted).toEqual([]);
    expect(answer.invalid).toEqual([expect.objectContaining({ id: 'session:w1', reason: 'bad_body' })]);
    expect((await readAsNewBuild(updated)).bodies).toEqual({});
  });

  it('[DATA-008] is one of 200 sent in one go after an import, and all 3,000 sets are there', async () => {
    const ids = Array.from({ length: 200 }, (_, i) => `import-${i}`);
    const lift = (name: string) => ({ name, sets: Array.from({ length: 5 }, () => ({ weightKg: 60, reps: 8, done: true })) });
    const lifts = ['Row', 'Press', 'Curl'].map(lift);
    const answer = await sendAsLastBuild(
      old,
      Object.fromEntries(ids.map((id) => [`session:${id}`, { ...HEAD, id, exercises: lifts }])),
    );
    expect(answer.invalid).toEqual([]);
    expect(answer.accepted).toEqual(expect.arrayContaining(ids.map((id) => `session:${id}`)));
    const held = Object.keys((await readAsNewBuild(updated)).bodies);
    expect(held.filter((id) => id.startsWith('session:'))).toHaveLength(200);
    expect(held.filter((id) => id.startsWith('set:'))).toHaveLength(3000);
  });
});

describe('the same workout sent again by the last build', () => {
  it.each([
    ['at once, because the answer was lost', '18:00'],
    ['five minutes later', '18:05'],
  ])('[DATA-009] %s, does not double its sets', async (_, clock) => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt(clock);
    const again = await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    expect(again.accepted).toContain('session:w1');
    expect((await readAsNewBuild(updated)).bodies).toEqual(RECORDS);
    expect(await wholeWorkout(old)).toEqual(WORKOUT);
  });

  it('[DATA-009] by a phone that got it back from the server, does not double its sets', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    const { bodies } = await readAsLastBuild(updated);
    laterAt('18:05');
    await sendAsLastBuild(updated, { 'session:w1': bodies['session:w1'] });
    expect((await readAsNewBuild(updated)).bodies).toEqual(RECORDS);
    expect(await wholeWorkout(old)).toEqual(WORKOUT);
  });

  it('[DATA-009] with a set corrected, has the correction', async () => {
    const corrected = withSquats(WARM_UP, { ...TOP, weightKg: 105 }, DROP);
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt('18:05');
    await sendAsLastBuild(old, { 'session:w1': corrected });
    expect(await wholeWorkout(old)).toEqual(corrected);
    expect((await readAsNewBuild(updated)).bodies['set:w1.squat.1']).toEqual(setOf('squat', 1, { ...TOP, weightKg: 105 }));
  });
});

/**
 * A set keeps its id and its place number for good. The last build knows neither, so when a set is gone from the middle
 * the server sees which ones are unchanged. If it counted places instead, the third set would become the second.
 */
describe('a set that the last build takes out from between two others', () => {
  const SHORTER = withSquats(WARM_UP, DROP);
  const { 'set:w1.squat.1': _gone, ...LEFT } = RECORDS;

  beforeEach(async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt('18:05');
    await sendAsLastBuild(old, { 'session:w1': SHORTER });
  });

  it('[DATA-009] is gone from the workout that build reads, and the others are not', async () => {
    expect(await wholeWorkout(old)).toEqual(SHORTER);
  });

  it('[DATA-009] is the one a newer build is told to delete, and the others are as they were', async () => {
    expect(await readAsNewBuild(updated)).toEqual({ bodies: LEFT, deleted: ['set:w1.squat.1'] });
  });

  it('[DATA-009] takes no other set with it when the shorter workout is sent again', async () => {
    laterAt('18:10');
    await sendAsLastBuild(old, { 'session:w1': SHORTER });
    expect((await readAsNewBuild(updated)).bodies).toEqual(LEFT);
  });

  it('[DATA-009] does not make an edit on a newer build land on the wrong set, or twice', async () => {
    laterAt('19:00');
    await push(updated, edit('set:w1.squat.2', setOf('squat', 2, { ...DROP, weightKg: 105 }), at('18:30'), 0));
    expect(await wholeWorkout(old)).toEqual(withSquats(WARM_UP, { ...DROP, weightKg: 105 }));
  });

  it('[DATA-009] leaves room for one added after it, which replaces none of the others', async () => {
    const added = { weightKg: 80, reps: 12, done: true };
    laterAt('18:10');
    await sendAsLastBuild(old, { 'session:w1': withSquats(WARM_UP, DROP, added) });
    expect(await wholeWorkout(old)).toEqual(withSquats(WARM_UP, DROP, added));
    const { bodies } = await readAsNewBuild(updated);
    expect(bodies).toMatchObject(LEFT);
    expect(Object.values(bodies)).toHaveLength(Object.values(LEFT).length + 1);
  });
});

describe('three sets that are alike', () => {
  it('[DATA-009] are two, and one is told as deleted, when the last build takes one out', async () => {
    await sendAsLastBuild(old, { 'session:w1': withSquats(TOP, TOP, TOP) });
    laterAt('18:05');
    await sendAsLastBuild(old, { 'session:w1': withSquats(TOP, TOP) });
    expect(await wholeWorkout(old)).toEqual(withSquats(TOP, TOP));
    const { bodies, deleted } = await readAsNewBuild(updated);
    const left = Object.keys(bodies).filter((id) => id.startsWith('set:w1.squat.'));
    expect(left).toHaveLength(2);
    expect(deleted).toHaveLength(1);
    expect([...left, ...deleted].sort()).toEqual(['set:w1.squat.0', 'set:w1.squat.1', 'set:w1.squat.2']);
  });
});

describe('a workout of the last build that is taken away', () => {
  it('[DATA-009] by removing it on the phone, goes with all its sets', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt('18:05');
    const answer = await sendAsLastBuild(old, { 'session:w1': null });
    expect(answer.accepted).toContain('session:w1');
    const [last, next] = [await readAsLastBuild(old), await readAsNewBuild(updated)];
    expect([last.bodies, next.bodies]).toEqual([{}, {}]);
    expect(last.deleted).toContain('session:w1');
    expect(next.deleted).toContain('session:w1');
  });

  it('[DATA-004] by a no to training, leaves the server with all its sets, and no phone is told to delete it', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    await old.answer('training', false, at('17:59'));
    expect(await readAsNewBuild(updated)).toEqual({ bodies: {}, deleted: [] });
    expect(db.tablesHolding('Legs, heavy')).toEqual([]);
    expect(db.tablesHolding('102.5')).toEqual([]);
  });
});

describe('a workout of the last build and an edit on a newer one', () => {
  const heavier = setOf('squat', 1, { ...TOP, weightKg: 110 });

  it('[DATA-009] its sets count as edited when they arrived, so an edit from before that is refused', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt('19:00');
    const answer = await push(updated, edit('set:w1.squat.1', heavier, at('17:30'), 0));
    expect(answer.accepted).toEqual([]);
    expect(answer.stale).toEqual([
      expect.objectContaining({ id: 'set:w1.squat.1', editedAt: at('18:00'), body: RECORDS['set:w1.squat.1'] }),
    ]);
  });

  it('[DATA-009] a set edited after that is changed inside the workout the last build reads, and nothing else is', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt('19:00');
    const answer = await push(updated, edit('set:w1.squat.1', heavier, at('18:30'), 0));
    expect(answer.accepted).toEqual(['set:w1.squat.1']);
    expect(await wholeWorkout(old)).toEqual(withSquats(WARM_UP, { ...TOP, weightKg: 110 }, DROP));
  });

  it('[DATA-009] a set removed after that is not in the workout the last build reads', async () => {
    await sendAsLastBuild(old, { 'session:w1': WORKOUT });
    laterAt('19:00');
    await push(updated, removal('set:w1.squat.1', at('18:30'), 0));
    expect(await wholeWorkout(old)).toEqual(withSquats(WARM_UP, DROP));
  });
});

const PROFILE = {
  sex: 'female',
  birthYear: 1990,
  heightCm: 170,
  weightKg: 68.4,
  targetWeightKg: null,
  goal: 'maintain',
  intensity: 'steady',
  focus: 'general',
  activity: 'moderate',
  weightUnit: 'lb',
  workoutTime: '17:30',
  notificationsPerDay: 0,
  waterTargetMl: 2500,
  noLossTargets: false,
};
const PORRIDGE = {
  id: 'f1',
  day: '2026-12-30',
  at: at('07:10'),
  meal: 'breakfast',
  item: {
    key: 'quick:Porridge:310',
    name: 'Porridge',
    brand: null,
    servingLabel: '1 bowl',
    perServing: { kcal: 310, proteinG: 11, carbsG: null, fatG: null },
    barcode: null,
  },
  quantity: 1.5,
  source: 'quick',
};
const drink = (id: string, ml: number) => ({ id, day: '2026-12-30', at: at('08:00'), ml, vessel: null });

const OTHER_KINDS: [string, unknown][] = [
  ['profile', PROFILE],
  ['prefs', { onSkippedWorkout: 'adjust', onMissedFood: null, snoozed: { 'missed-food': '2026-12-29' } }],
  ['food:f1', PORRIDGE],
  ['water:d1', drink('d1', 473.176)],
  ['check:2026-12-30', { day: '2026-12-30', viewedAt: null, feel: 4, waterMl: 0 }],
  ['routine:legs', { id: 'legs', name: 'Legs', exercises: [SQUAT.plan, BENCH.plan], order: 0 }],
  ['program:p1', { id: 'p1', name: 'My week', kind: 'rotation', days: ['legs', null], position: 0, lastDay: null, block: null }],
  [
    'exercise:own-1',
    {
      id: 'own-1',
      name: 'Belt squat',
      liftType: 'compound',
      equipment: 'machine',
      lowerBody: true,
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      custom: true,
      repRange: [6, 10],
    },
  ],
  [
    'lifting',
    {
      activeProgramId: 'p1',
      seeded: true,
      askEffort: false,
      restSec: { compound: 180, 'two-muscle': 120, isolation: 0 },
      warmupRestSec: 60,
      sound: true,
      lockScreen: true,
      focusAlerts: false,
      bar: { lb: 45, kg: 20 },
      plates: { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] },
    },
  ],
];

describe('the other records of the last build, sent without an edit time', () => {
  it.each(OTHER_KINDS)('[DATA-008] %s is taken, and both builds get it back as it was', async (id, body) => {
    const answer = await sendAsLastBuild(old, { [id]: body });
    expect(answer).toEqual({ accepted: [id], invalid: [] });
    expect((await readAsLastBuild(old)).bodies).toEqual({ [id]: body });
    expect((await readAsNewBuild(updated)).bodies).toEqual({ [id]: body });
  });

  it('[DATA-009] one that is changed and sent again replaces the first', async () => {
    await sendAsLastBuild(old, { profile: PROFILE });
    laterAt('18:05');
    await sendAsLastBuild(old, { profile: { ...PROFILE, weightKg: 67.9 } });
    expect((await readAsLastBuild(old)).bodies).toEqual({ profile: { ...PROFILE, weightKg: 67.9 } });
  });
});

/** The last build asks for these ids after a second yes: it sends what the server does not know, and nothing that was deleted. */
describe('what was deleted, read by the last build', () => {
  beforeEach(async () => {
    await sendAsLastBuild(old, { 'food:f1': PORRIDGE, 'water:d1': drink('d1', 250), 'water:d2': drink('d2', 500) });
    laterAt('18:05');
  });

  it('[DATA-009] is named by its id alone', async () => {
    await sendAsLastBuild(old, { 'food:f1': null, 'water:d1': null });
    const { bodies, deleted, text } = await readAsLastBuild(old);
    expect([...(deleted ?? [])].sort()).toEqual(['food:f1', 'water:d1']);
    expect(bodies).toEqual({ 'water:d2': drink('d2', 500) });
    expect(text).not.toContain('Porridge');
  });

  it('[DATA-009] is named too when a phone with a newer build deleted it', async () => {
    await push(updated, removal('water:d1', at('18:04'), 0));
    const { bodies, deleted } = await readAsLastBuild(old);
    expect(deleted).toEqual(['water:d1']);
    expect(Object.keys(bodies).sort()).toEqual(['food:f1', 'water:d2']);
  });
});
