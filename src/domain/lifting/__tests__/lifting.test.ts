import { fromKg, toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '../../log';
import {
  afterSession,
  blockSets,
  buildExercises,
  DEFAULT_LIFTING as S,
  e1rmKg,
  editSet,
  exerciseHistory,
  floorLoadable,
  newBlock,
  nextSet,
  nextTargets,
  planFor,
  platesPerSide,
  restAfter,
  sessionPrs,
  setWarmupCount,
  upNext,
  warmupCounts,
  warmupSets,
  weekStrip,
  withKind,
  type Exercise,
  type Program,
  type Routine,
} from '..';

const lb = (n: number) => toKg(n, 'lb');
const ex = (id: string, over: Partial<Exercise> = {}): Exercise => ({
  id,
  name: id,
  liftType: 'compound',
  equipment: 'barbell',
  lowerBody: false,
  primaryMuscles: [],
  secondaryMuscles: [],
  ...over,
});
const bench = planFor(ex('bench'), 'bench');
const done = (w: number, reps: number[], rir: number | null = null): LiftSet[] =>
  reps.map((r, i) => ({ weightKg: lb(w), reps: r, done: true, kind: 'work', rir: i === reps.length - 1 ? rir : null }));
const show = (sets: readonly { weightKg: number | null; reps: number | null }[]) =>
  sets.map((s) => (s.weightKg === null ? '-' : `${Math.round(fromKg(s.weightKg, 'lb') * 100) / 100}x${s.reps}`)).join(' ');

describe('double progression', () => {
  const next = (w: number, reps: number[], rir: number | null = null, plan = bench) =>
    show(nextTargets(plan, done(w, reps, rir), 'lb').sets);
  it('adds a rep to each set below the top', () => expect(next(225, [8, 8, 7, 6])).toBe('225x8 225x8 225x8 225x7'));
  it('adds 5 lb when every set tops the range', () => expect(next(225, [8, 8, 8, 8])).toBe('230x6 230x6 230x6 230x6'));
  it('adds 10 lb with 3 or more left on the last set', () => expect(next(225, [8, 8, 8, 8], 3)).toBe('235x6 235x6 235x6 235x6'));
  it('adds the usual 5 lb with 2 left', () => expect(next(225, [8, 8, 8, 8], 2)).toBe('230x6 230x6 230x6 230x6'));
  it('keeps the weight below the range', () => expect(next(230, [5, 5, 4, 4])).toBe('230x6 230x6 230x6 230x6'));
  it('adds 10 lb to lower-body barbell lifts, easy or not', () => {
    const squat = planFor(ex('squat', { lowerBody: true }), 'squat');
    expect(next(315, [8, 8, 8, 8], null, squat)).toBe('325x6 325x6 325x6 325x6');
    expect(next(315, [8, 8, 8, 8], 4, squat)).toBe('325x6 325x6 325x6 325x6');
  });
  it('is empty the first time', () => expect(show(nextTargets(bench, null, 'lb').sets)).toBe('- - - -'));
  it('never jumps after a workout cut short', () => {
    const open: LiftSet = { weightKg: lb(225), reps: 8, done: false };
    expect(show(nextTargets(bench, [...done(225, [8, 8]), open, open], 'lb').sets)).toBe('225x8 225x8 225x8 225x8');
  });
  it('ignores warm-ups', () => {
    const last: LiftSet[] = [{ weightKg: lb(45), reps: 10, done: true, kind: 'warmup' }, ...done(225, [8, 8, 8, 8])];
    expect(nextTargets(bench, last, 'lb').reason).toBe('add-weight');
  });
  it('uses 2.5 and 5 kg in kilograms', () => {
    const last: LiftSet[] = [8, 8, 8, 8].map((reps) => ({ weightKg: 100, reps, done: true }));
    expect(nextTargets(bench, last, 'kg').sets[0]!.weightKg).toBe(102.5);
    expect(
      nextTargets(
        bench,
        last.map((s) => ({ ...s, rir: 3 })),
        'kg',
      ).sets[0]!.weightKg,
    ).toBe(105);
  });
  it('honours a custom step, and only adds reps without weight', () => {
    expect(next(100, [8, 8, 8, 8], null, { ...bench, stepKg: lb(2.5) })).toBe('102.5x6 102.5x6 102.5x6 102.5x6');
    expect(nextTargets(bench, [{ weightKg: null, reps: 9, done: true }], 'lb', 1).sets[0]).toEqual({ weightKg: null, reps: 10 });
  });
});

describe('warm-ups and plates', () => {
  const ramp = (n: number) => show(warmupSets(n, lb(225), bench, S, 'lb'));
  it('matches the scheme for a 225 lb bench', () => {
    expect(ramp(0)).toBe('');
    expect(ramp(1)).toBe('135x5');
    expect(ramp(2)).toBe('45x10 155x4');
    expect(ramp(3)).toBe('45x10 135x5 190x3');
    expect(ramp(4)).toBe('45x10 110x6 155x4 190x2');
    expect(ramp(5)).toBe('45x10 90x6 120x5 155x3 190x2');
  });
  it('gives 3 to the first big lift only, unless told otherwise', () => {
    const iso = planFor(ex('raise', { liftType: 'isolation', equipment: 'dumbbell' }), 'raise');
    expect(warmupCounts([iso, bench, bench])).toEqual([0, 3, 0]);
    expect(
      warmupCounts([
        { ...bench, warmups: 5 },
        { ...bench, warmups: 1 },
      ]),
    ).toEqual([5, 1]);
  });
  it('starts lifts without a bar at 30%', () =>
    expect(show(warmupSets(3, lb(100), { equipment: 'dumbbell' }, S, 'lb'))).toBe('30x10 60x5 85x3'));
  it('shows plates per side', () => {
    expect(platesPerSide(225, S, 'lb')).toEqual({ perSide: [45, 45], closest: null });
    expect(platesPerSide(190, S, 'lb')!.perSide).toEqual([45, 25, 2.5]);
    expect(platesPerSide(45, S, 'lb')!.perSide).toEqual([]);
    expect(platesPerSide(40, S, 'lb')).toBeNull();
    expect(platesPerSide(227, S, 'lb')!.closest).toBe(225);
  });
  it('rounds to the plates you own', () => {
    const rack = { bar: { lb: 45, kg: 20 }, plates: { lb: [45, 25], kg: [20] } };
    expect(floorLoadable(190, 'barbell', rack, 'lb')).toBe(185);
    expect(floorLoadable(100, 'barbell', rack, 'lb')).toBe(95);
  });
});

const R: Routine[] = ['Upper', 'Lower', 'Push', 'Pull', 'Legs'].map((id, order) => ({ id, name: id, order, exercises: [bench] }));
const split: Program = {
  id: 'p',
  name: 'Split',
  kind: 'rotation',
  days: ['Upper', 'Lower', null, 'Push', 'Pull', 'Legs', null],
  position: 0,
  lastDay: null,
  block: null,
};
const twoDone = afterSession(afterSession(split, R, 0, '2026-12-21'), R, 1, '2026-12-22'); // Monday, Tuesday

describe('programs', () => {
  it('slides after a missed day and never skips one', () => {
    expect(upNext(twoDone, R, '2026-12-23')).toMatchObject({ dayIndex: 3, restToday: true });
    expect(upNext(twoDone, R, '2026-12-24')).toMatchObject({ dayIndex: 3, restToday: false });
    // Thursday and Friday missed: Push still waits on Saturday.
    expect(upNext(twoDone, R, '2026-12-26')!.routine.name).toBe('Push');
    expect(upNext(afterSession(twoDone, R, 3, '2026-12-26'), R, '2026-12-27')!.routine.name).toBe('Pull');
  });
  it('shows the week with rest days', () => {
    const did = [
      { day: '2026-12-21', title: 'Upper' },
      { day: '2026-12-22', title: 'Lower' },
    ];
    const week = (today: string) => weekStrip(twoDone, R, did, today).map((d) => d.label);
    const usual = ['Upper', 'Lower', 'Rest', 'Push', 'Pull', 'Legs', 'Rest'];
    expect(week('2026-12-22')).toEqual(usual);
    expect(week('2026-12-23')).toEqual(usual);
    expect(week('2026-12-24')).toEqual(usual);
    expect(week('2026-12-25')).toEqual(['Upper', 'Lower', 'Rest', 'Rest', 'Push', 'Pull', 'Legs']);
  });
  it('leaves the order alone when another day is done early', () => expect(afterSession(split, R, 4, '2026-12-21')).toBe(split));
  it('passes over a deleted routine', () => {
    const p = afterSession(split, R, 0, '2026-12-21');
    const left = R.filter((r) => r.id !== 'Lower');
    expect(upNext(p, left, '2026-12-22')!.routine.name).toBe('Push');
  });
  it('adds a set a week, then halves for the deload', () => {
    const push = [4, 3, 3, 3, 2, 2];
    const at = (week: number) => blockSets(push, { weeks: 6, week, done: [] });
    expect([1, 2, 3, 4, 5, 6].map((w) => at(w).reduce((a, b) => a + b, 0))).toEqual([17, 18, 19, 20, 21, 9]);
    expect(at(3)).toEqual([5, 4, 3, 3, 2, 2]);
  });
  it('ends a block week when its sessions are done, and keeps its place when the kind changes', () => {
    let p = withKind(split, 'block');
    expect(p.block).toEqual(newBlock(6));
    for (const [i, day] of [
      [0, '2026-12-21'],
      [1, '2026-12-22'],
      [3, '2026-12-28'],
      [4, '2026-12-29'],
    ] as const)
      p = afterSession(p, R, i, day);
    expect(p.block!.week).toBe(1);
    expect(upNext(p, R, '2026-12-30')!.routine.name).toBe('Legs');
    p = afterSession(p, R, 5, '2026-12-30');
    expect(p.block).toMatchObject({ week: 2, done: [] });
    expect(withKind(withKind(p, 'list'), 'block').block!.week).toBe(2);
  });
});

const session = (id: string, day: string, exercises: LiftExercise[], over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id,
  kind: 'lift',
  title: 'Upper',
  day,
  startedAt: `${day}T17:00:00.000Z`,
  endedAt: `${day}T18:00:00.000Z`,
  exercises,
  run: null,
  mobility: null,
  notes: '',
  ...over,
});

describe('building and running a session', () => {
  const past = [session('a', '2026-12-14', [{ name: 'bench', exerciseId: 'bench', sets: done(225, [8, 8, 7, 6]) }])];
  const cold = { ...bench, warmups: 0 };
  const build = (plan: typeof bench, sessions: WorkoutSession[], block = null as Parameters<typeof buildExercises>[0]['block']) =>
    buildExercises({ plans: [plan], sessions, unit: 'lb', settings: S, block })[0]!.exercise;

  it('fills in warm-ups and targets', () =>
    expect(show(build(bench, past).sets)).toBe('45x10 135x5 190x3 225x8 225x8 225x8 225x7'));
  it('finds history logged by name before the library existed', () => {
    const old = [session('a', '2026-12-14', [{ name: ' Bench ', sets: done(200, [8, 8, 8, 8]) }])];
    expect(show(build(cold, old).sets)).toBe('205x6 205x6 205x6 205x6');
  });
  it('deloads at 90% and does not count it afterwards', () => {
    expect(show(build(cold, past, { weeks: 6, week: 6, done: [] }).sets)).toBe('200x8 200x8');
    const deloaded = session('d', '2026-12-21', [{ name: 'bench', exerciseId: 'bench', sets: done(200, [8, 8]) }], {
      program: { programId: 'p', routineId: 'Upper', dayIndex: 0, week: 6, deload: true },
    });
    expect(show(build(cold, [...past, deloaded]).sets)).toBe('225x8 225x8 225x8 225x7');
  });
  it('copies the first set typed into a new lift, and builds its warm-ups', () => {
    const e = editSet(build(bench, []), 3, { weightKg: lb(225), reps: 8 }, S, 'lb');
    expect(show(e.sets)).toBe('45x10 135x5 190x3 225x8 225x8 225x8 225x8');
    expect(show(setWarmupCount(e, 1, S, 'lb').sets)).toBe('135x5 225x8 225x8 225x8 225x8');
  });

  const tick = (list: LiftExercise[], e: number, s: number) =>
    list.map((x, i) => (i === e ? { ...x, sets: x.sets.map((y, j) => (j === s ? { ...y, done: true } : y)) } : x));

  it('alternates a superset and rests only after the pair', () => {
    const iso = (id: string): LiftExercise => ({
      name: id,
      exerciseId: id,
      plan: { ...bench, key: id, exerciseId: id, liftType: 'isolation', superset: 'a' },
      sets: [1, 2].map(() => ({ weightKg: 10, reps: 12, done: false })),
    });
    let list = [iso('raise'), iso('pushdown')];
    expect(nextSet(list)).toEqual({ exercise: 0, set: 0 });
    list = tick(list, 0, 0);
    expect(nextSet(list, { exercise: 0, set: 0 })).toEqual({ exercise: 1, set: 0 });
    expect(restAfter(list, { exercise: 0, set: 0 }, S)).toBe(0);
    list = tick(list, 1, 0);
    expect(nextSet(list, { exercise: 1, set: 0 })).toEqual({ exercise: 0, set: 1 });
    expect(restAfter(list, { exercise: 1, set: 0 }, S)).toBe(90);
    list = tick(tick(list, 0, 1), 1, 1);
    expect(nextSet(list, { exercise: 1, set: 1 })).toBeNull();
    expect(restAfter(list, { exercise: 1, set: 1 }, S)).toBe(0);
  });
  it('rests by lift type, and 1:00 after a warm-up', () => {
    const b = build(bench, past);
    expect(restAfter(tick([b], 0, 0), { exercise: 0, set: 0 }, S)).toBe(60);
    expect(restAfter(tick([b], 0, 3), { exercise: 0, set: 3 }, S)).toBe(180);
  });
});

describe('records', () => {
  it('uses Epley: 225 x 8 is 285', () => expect(Math.round(fromKg(e1rmKg(lb(225), 8), 'lb'))).toBe(285));
  it('puts the record on the session where it happened and ignores warm-ups', () => {
    const heavyWarmup: LiftSet = { weightKg: lb(400), reps: 5, done: true, kind: 'warmup' };
    const list = [
      session('a', '2026-12-07', [{ name: 'bench', sets: done(220, [8, 8]) }]),
      session('b', '2026-12-14', [{ name: 'bench', sets: [heavyWarmup, ...done(225, [8, 7])] }]),
      session('c', '2026-12-21', [{ name: 'bench', sets: done(225, [8, 8]) }]),
    ];
    expect(exerciseHistory(list, { name: 'Bench' }).map((r) => [r.sessionId, r.prs])).toEqual([
      ['c', []],
      ['b', ['e1rm', 'heaviest']],
      ['a', []],
    ]);
    expect(sessionPrs(list, list[1]!)).toHaveLength(1);
    expect(sessionPrs(list, list[2]!)).toHaveLength(0);
  });
});
