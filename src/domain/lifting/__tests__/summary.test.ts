import { toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '../../log';
import type { DayMetrics, Workout } from '../../types';
import { DEFAULT_LIFTING, planFor, type Exercise, type Routine } from '..';
import {
  applyChanges,
  changesQuestion,
  daysWithoutOwnWorkouts,
  findRecorded,
  formatTimeRange,
  isFresh,
  liftResults,
  nextForMain,
  overlapShare,
  routineChanges,
  sessionTotals,
  withoutOwnWorkouts,
} from '../summary';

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
const done = (w: number, r: number): LiftSet => ({ weightKg: lb(w), reps: r, done: true, kind: 'work' });
const plan = (id: string, sets: number, over: Partial<Exercise> = {}) => ({ ...planFor(ex(id, over), id), sets });

function lift(exercises: LiftExercise[], over: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 's1',
    kind: 'lift',
    title: 'Upper',
    day: '2026-12-21',
    startedAt: '2026-12-21T17:15:00.000Z',
    endedAt: '2026-12-21T18:21:00.000Z',
    exercises,
    run: null,
    mobility: null,
    notes: '',
    program: { programId: 'p', routineId: 'r', dayIndex: 0, week: null, deload: false },
    ...over,
  };
}
const benchEx = (n = 4, reps = 8): LiftExercise => ({
  name: 'Bench',
  exerciseId: 'bench',
  plan: plan('bench', n),
  sets: [{ weightKg: lb(135), reps: 5, done: true, kind: 'warmup' }, ...Array.from({ length: n }, () => done(225, reps))],
});
const routine = (...plans: ReturnType<typeof plan>[]): Routine => ({ id: 'r', name: 'Upper', exercises: plans, order: 0 });

describe('sessionTotals', () => {
  it('counts done work sets and their volume, not warm-ups or sets left', () => {
    const e = benchEx(3);
    const s = lift([{ ...e, sets: [...e.sets, { weightKg: lb(225), reps: 8, done: false, kind: 'work' }] }]);
    const t = sessionTotals(s);
    expect(t.workSets).toBe(3);
    expect(t.volumeKg).toBeCloseTo(lb(225) * 24, 5);
    expect(t.minutes).toBe(66);
  });
});

describe('formatTimeRange', () => {
  it('shares the PM when both sides match', () => {
    expect(formatTimeRange(new Date(2026, 11, 21, 17, 15), new Date(2026, 11, 21, 18, 21))).toBe('5:15 to 6:21 PM');
  });
  it('shows both when they differ', () => {
    expect(formatTimeRange(new Date(2026, 11, 21, 11, 40), new Date(2026, 11, 21, 12, 50))).toBe('11:40 AM to 12:50 PM');
  });
});

describe('nextForMain', () => {
  it('names the first big compound and its next target', () => {
    const curl: LiftExercise = {
      name: 'Curl',
      exerciseId: 'curl',
      plan: plan('curl', 3, { liftType: 'isolation' }),
      sets: [done(30, 12)],
    };
    const s = lift([curl, benchEx(4, 8)]);
    const n = nextForMain(s, [s], 'lb', DEFAULT_LIFTING);
    expect(n?.name).toBe('Bench');
    // 4 sets of 8 tops the 6 to 8 range, so the weight goes up and the reps start over.
    expect(n?.text).toBe('230 × 6, 6, 6, 6');
  });
  it('is null the first time a lift is done without a plan', () => {
    const e: LiftExercise = { name: 'Old', sets: [done(100, 5)] };
    expect(nextForMain(lift([e]), [], 'lb', DEFAULT_LIFTING)).toBeNull();
  });
  it('after a deload uses the last normal session', () => {
    const normal = lift([benchEx(4, 7)], { id: 'a', startedAt: '2026-12-14T17:00:00.000Z', endedAt: '2026-12-14T18:00:00.000Z' });
    const deload = lift([{ ...benchEx(2, 8), sets: [done(200, 8), done(200, 8)] }], {
      program: { programId: 'p', routineId: 'r', dayIndex: 0, week: 6, deload: true },
    });
    expect(nextForMain(deload, [normal, deload], 'lb', DEFAULT_LIFTING, routine(plan('bench', 4)))?.text).toBe(
      '225 × 8, 8, 8, 8',
    );
  });
});

describe('routineChanges', () => {
  const base = routine(plan('bench', 4), plan('lateral', 3, { liftType: 'isolation' }));
  const session = (lat: number, extra: LiftExercise[] = []) =>
    lift([
      benchEx(4),
      {
        name: 'lateral',
        exerciseId: 'lateral',
        plan: plan('lateral', 3, { liftType: 'isolation' }),
        sets: Array.from({ length: lat }, () => done(20, 12)),
      },
      ...extra,
    ]);

  it('is empty when nothing changed', () => {
    expect(routineChanges(session(3), base)).toEqual([]);
  });

  it('sees an added set', () => {
    const c = routineChanges(session(4), base);
    expect(c).toEqual([{ kind: 'sets', key: 'lateral', name: 'lateral', delta: 1 }]);
    expect(changesQuestion(c, 'Upper')).toBe('You added a set of lateral. Keep it in Upper?');
  });

  it('keeps both an added set and the drop set it was made', () => {
    const s = session(4);
    const lateral = s.exercises[1]!;
    const sets = lateral.sets.map((x, i) => (i === 3 ? { ...x, style: 'drop' as const } : x));
    const c = routineChanges({ ...s, exercises: [s.exercises[0]!, { ...lateral, sets }] }, base);
    expect(c.map((x) => x.kind)).toEqual(['sets', 'lastSet']);
    expect(applyChanges(base, c).exercises.find((p) => p.key === 'lateral')).toMatchObject({ sets: 4, lastSet: 'drop' });
    expect(changesQuestion(c, 'Upper')).toMatch(/Upper\?$/);
  });

  it('does not count a block week built with more sets than the routine', () => {
    // The routine says 3; week 3 of a block built 4, and the user did all 4.
    const built = lift([
      {
        name: 'lateral',
        exerciseId: 'lateral',
        plan: plan('lateral', 4, { liftType: 'isolation' }),
        sets: Array.from({ length: 4 }, () => done(20, 12)),
      },
      benchEx(4),
    ]);
    expect(routineChanges(built, base)).toEqual([]);
  });

  it('sees an extra set on top of the block build, and keeps it relative to the routine', () => {
    const built = lift([
      {
        name: 'lateral',
        exerciseId: 'lateral',
        plan: plan('lateral', 4, { liftType: 'isolation' }),
        sets: Array.from({ length: 5 }, () => done(20, 12)),
      },
      benchEx(4),
    ]);
    const c = routineChanges(built, base);
    expect(c).toEqual([{ kind: 'sets', key: 'lateral', name: 'lateral', delta: 1 }]);
    expect(applyChanges(base, c).exercises.find((p) => p.key === 'lateral')?.sets).toBe(4);
  });

  it('sees added, removed and swapped lifts', () => {
    const fly: LiftExercise = { name: 'Fly', exerciseId: 'fly', plan: plan('fly', 3), sets: [done(30, 10)] };
    const added = routineChanges(session(3, [fly]), base);
    expect(added).toMatchObject([{ kind: 'added', sets: 1 }]);
    expect(applyChanges(base, added).exercises.map((p) => p.exerciseId)).toEqual(['bench', 'lateral', 'fly']);

    const without = lift([benchEx(4)]);
    const removed = routineChanges(without, base);
    expect(removed).toEqual([{ kind: 'removed', key: 'lateral', name: 'lateral' }]);
    expect(applyChanges(base, removed).exercises.map((p) => p.key)).toEqual(['bench']);

    const swapped = routineChanges(lift([benchEx(4), fly]), base);
    expect(swapped).toMatchObject([{ kind: 'swapped', key: 'lateral', from: 'lateral' }]);
    const out = applyChanges(base, swapped);
    expect(out.exercises.map((p) => p.exerciseId)).toEqual(['bench', 'fly']);
    expect(out.exercises[1]!.sets).toBe(3);
  });

  it('ignores an added lift that was never done', () => {
    const idle: LiftExercise = {
      name: 'Fly',
      exerciseId: 'fly',
      plan: plan('fly', 3),
      sets: [{ weightKg: null, reps: null, done: false, kind: 'work' }],
    };
    expect(routineChanges(session(3, [idle]), base)).toEqual([]);
  });

  it('asks nothing in a deload or without a routine', () => {
    const d = { ...session(5), program: { programId: 'p', routineId: 'r', dayIndex: 0, week: 6, deload: true } };
    expect(routineChanges(d, base)).toEqual([]);
    expect(routineChanges(session(5), null)).toEqual([]);
  });

  it('keeps several changes in one question', () => {
    const q = changesQuestion(
      [
        { kind: 'sets', key: 'a', name: 'Bench', delta: 2 },
        { kind: 'removed', key: 'b', name: 'Curl' },
      ],
      'Upper',
    );
    expect(q).toBe('You added 2 sets of bench. You removed curl. Keep them in Upper?');
  });
});

describe('Apple Health overlap', () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 21, h, m));
  const mine = { start: at(17, 15), end: at(18, 21) };

  it('measures the share of this workout that is covered', () => {
    expect(overlapShare(mine, { start: at(17, 0), end: at(19, 0) })).toBe(1);
    expect(overlapShare(mine, { start: at(17, 15), end: at(17, 48) })).toBeCloseTo(0.5, 2);
    expect(overlapShare(mine, { start: at(19, 0), end: at(20, 0) })).toBe(0);
  });

  it('links only to a strength workout covering more than half', () => {
    const watch = { id: 'w', start: at(17, 14), end: at(18, 20), strength: true };
    expect(findRecorded(mine, [watch])).toBe(watch);
    expect(findRecorded(mine, [{ ...watch, strength: false }])).toBeNull();
    // Exactly half is not more than half.
    expect(findRecorded(mine, [{ id: 'h', start: at(17, 15), end: at(17, 48), strength: true }])).toBeNull();
    expect(findRecorded(mine, [{ id: 'x', start: at(17, 15), end: at(17, 40), strength: true }])).toBeNull();
  });

  it('picks the best match', () => {
    const a = { id: 'a', start: at(17, 15), end: at(17, 55), strength: true };
    const b = { id: 'b', start: at(17, 10), end: at(18, 25), strength: true };
    expect(findRecorded(mine, [a, b])?.id).toBe('b');
  });
});

describe('counting a workout once', () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 21, h, m));
  const imported = (over: Partial<Workout> & { id?: string }): Workout & { id?: string } => ({
    start: at(17, 15),
    end: at(18, 21),
    activity: 'Traditional strength training',
    durationMin: 66,
    energyKcal: null,
    sourceName: 'Health',
    ...over,
  });
  const own = lift([benchEx()], { health: { status: 'saved', workoutId: 'hk-1', kcal: 300 } });

  it('drops the Health copy by id, even if the times drifted', () => {
    const copy = imported({ id: 'hk-1', start: at(16, 0), end: at(16, 10), activity: 'Other' });
    expect(withoutOwnWorkouts([copy], [own])).toEqual([]);
  });

  it('drops a Watch strength workout that overlaps by more than half', () => {
    const watch = imported({ id: 'watch', start: at(17, 10), end: at(18, 25) });
    expect(withoutOwnWorkouts([watch], [{ ...own, health: null }])).toEqual([]);
  });

  it('keeps a run at the same time, and a strength workout elsewhere in the day', () => {
    const run = imported({ activity: 'Running' });
    const later = imported({ start: at(20, 0), end: at(20, 30), durationMin: 30 });
    expect(withoutOwnWorkouts([run, later], [own])).toEqual([run, later]);
  });

  it('drops the Health copy of a workout imported from another app, whatever time it says', () => {
    const later = imported({ start: at(20, 0), end: at(20, 30), durationMin: 30 });
    expect(withoutOwnWorkouts([later], [{ ...own, health: null, importKey: 'macrofactor:x' }])).toEqual([]);
  });

  it('keeps everything when the Telic session is still open', () => {
    expect(withoutOwnWorkouts([imported({})], [{ ...own, endedAt: null }])).toHaveLength(1);
  });

  it('recomputes the minutes of a day', () => {
    const day = (workouts: Workout[]): DayMetrics => ({
      day: '2026-12-21',
      hrv: null,
      restingHr: null,
      restingHrCarried: false,
      sleep: null,
      steps: null,
      workouts,
      workoutMin: workouts.reduce((a, w) => a + w.durationMin, 0),
    });
    const run = imported({ activity: 'Running', durationMin: 30 });
    const out = daysWithoutOwnWorkouts([day([imported({ id: 'hk-1' }), run])], [own]);
    expect(out[0]!.workouts).toEqual([run]);
    expect(out[0]!.workoutMin).toBe(30);
  });
});

describe('isFresh', () => {
  const now = new Date('2026-12-21T18:30:00.000Z').getTime();
  it('is only a session just finished, with nothing saved yet', () => {
    expect(isFresh(lift([benchEx()]), now)).toBe(true);
    expect(isFresh(lift([benchEx()], { health: { status: 'failed', workoutId: null, kcal: null } }), now)).toBe(false);
    expect(isFresh(lift([benchEx()], { endedAt: null }), now)).toBe(false);
    expect(isFresh(lift([benchEx()]), now + 24 * 3_600_000)).toBe(false);
    expect(isFresh(lift([benchEx()], { importKey: 'x' }), now)).toBe(false);
  });
});

describe('changes to the last set and the rest', () => {
  const r = () => routine(plan('bench', 4));

  it('asks about a last set taken to failure, and keeps it in the routine', () => {
    const e = benchEx();
    const s = lift([{ ...e, sets: e.sets.map((x, i) => (i === e.sets.length - 1 ? { ...x, style: 'failure' as const } : x)) }]);
    const changes = routineChanges(s, r());
    expect(changes).toEqual([{ kind: 'lastSet', key: 'bench', name: 'bench', style: 'failure' }]);
    expect(changesQuestion(changes, 'Upper')).toBe('You took the last set of bench to failure. Keep it in Upper?');
    const kept = applyChanges(r(), changes);
    expect(kept.exercises[0]!.lastSet).toBe('failure');
    expect(routineChanges(s, kept)).toEqual([]);
    expect(routineChanges(lift([benchEx()]), kept)).toMatchObject([{ kind: 'lastSet', style: null }]);
    expect(applyChanges(kept, [{ kind: 'lastSet', key: 'bench', name: 'bench', style: null }]).exercises[0]).not.toHaveProperty(
      'lastSet',
    );
  });

  it('sees a changed last set also when sets were added after it', () => {
    const kept = applyChanges(r(), [{ kind: 'lastSet', key: 'bench', name: 'bench', style: 'failure' }]);
    const e = benchEx();
    const plus = (style: 'failure' | 'drop' | null) =>
      lift([{ ...e, sets: [...e.sets.map((x, i) => (style && i === e.sets.length - 1 ? { ...x, style } : x)), done(80, 6)] }]);
    const kinds = (style: 'failure' | 'drop' | null) => routineChanges(plus(style), kept).filter((c) => c.kind === 'lastSet');
    expect(kinds('failure')).toEqual([]);
    expect(kinds('drop')).toMatchObject([{ style: 'drop' }]);
    expect(kinds(null)).toMatchObject([{ style: null }]);
    // A plan without a mark: one marked in the middle is not the last set.
    expect(routineChanges(plus('drop'), r()).filter((c) => c.kind === 'lastSet')).toEqual([]);
  });

  it('asks about a new rest', () => {
    const e = benchEx();
    const s = lift([{ ...e, plan: { ...e.plan!, restSec: 210 } }]);
    const changes = routineChanges(s, r());
    expect(changesQuestion(changes, 'Upper')).toBe('You set the rest after bench to 3:30. Keep it in Upper?');
    expect(applyChanges(r(), changes).exercises[0]!.restSec).toBe(210);
  });

  it('does not offer to drop a lift that was only skipped', () => {
    const e = benchEx();
    expect(routineChanges(lift([{ ...e, skipped: true, sets: e.sets.map((x) => ({ ...x, done: false })) }]), r())).toEqual([]);
  });
});

describe('liftResults', () => {
  const last = () =>
    lift([benchEx(4, 7)], { id: 's0', startedAt: '2026-12-14T17:15:00.000Z', endedAt: '2026-12-14T18:21:00.000Z' });

  it('says what was done, what changed and what is next', () => {
    const s = lift([benchEx(4, 8)]);
    expect(liftResults(s, [last(), s], 'lb', DEFAULT_LIFTING)).toEqual([
      { name: 'Bench', did: '225 × 8, 8, 8, 8', next: '230 × 6, 6, 6, 6', change: '+4 reps' },
    ]);
  });

  it('compares the weight first, and leaves out lifts that were not done', () => {
    const heavier = { ...benchEx(), sets: [done(230, 6)] };
    const idle: LiftExercise = { name: 'Row', exerciseId: 'row', plan: plan('row', 3), sets: [{ ...done(100, 8), done: false }] };
    expect(liftResults(lift([heavier, idle]), [last()], 'lb', DEFAULT_LIFTING).map((x) => x.change)).toEqual(['+5 lb']);
    expect(liftResults(lift([benchEx()]), [], 'lb', DEFAULT_LIFTING)[0]!.change).toBe('First time');
  });
});
