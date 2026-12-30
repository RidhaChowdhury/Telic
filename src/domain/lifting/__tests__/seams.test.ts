import { toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '../../log';
import { addSet } from '../edit';
import {
  buildExercises,
  currentSet,
  DEFAULT_LIFTING,
  finishSession,
  finishSet,
  planFor,
  reopenSet,
  type ExercisePlan,
  type LiftType,
  type Program,
  type Routine,
} from '../index';
import { nextForMain, routineChanges } from '../summary';

/** Bugs that only showed where two parts of lifting meet. */

const lb = (n: number) => toKg(n, 'lb');
const NOW = Date.parse('2026-12-21T17:00:00.000Z');
const plan = (id: string, sets: number, over: Partial<ExercisePlan> = {}, liftType: LiftType = 'compound'): ExercisePlan => ({
  ...planFor({ id, name: id, liftType, equipment: 'barbell', lowerBody: false, primaryMuscles: [], secondaryMuscles: [] }, id),
  sets,
  ...over,
});
const set = (w: number, reps: number, done: boolean, kind: 'work' | 'warmup' = 'work'): LiftSet => ({
  weightKg: lb(w),
  reps,
  done,
  kind,
  rir: null,
});
const lift = (p: ExercisePlan, sets: LiftSet[]): LiftExercise => ({ name: p.name, exerciseId: p.exerciseId, plan: p, sets });
const session = (exercises: LiftExercise[], over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 's',
  kind: 'lift',
  title: 'Upper',
  day: '2026-12-21',
  startedAt: '2026-12-21T16:00:00.000Z',
  endedAt: null,
  exercises,
  run: null,
  mobility: null,
  notes: '',
  program: { programId: 'p', routineId: 'r', dayIndex: 0, week: null, deload: false },
  ...over,
});
const routine = (id: string, plans: ExercisePlan[]): Routine => ({ id, name: id, order: 0, exercises: plans });
const program = (over: Partial<Program>): Program => ({
  id: 'p',
  name: 'P',
  kind: 'rotation',
  days: ['r', 'q'],
  position: 0,
  lastDay: null,
  block: null,
  ...over,
});
const ended = { endedAt: '2026-12-21T17:00:00.000Z' };

it('asks about a set added during the workout', () => {
  const s = addSet(session([lift(plan('bench', 2), [set(225, 8, true), set(225, 8, true)])]), 0);
  expect(routineChanges(s, routine('r', [plan('bench', 2)]))).toEqual([{ kind: 'sets', key: 'bench', name: 'bench', delta: 1 }]);
});

describe('a lift swapped after one of its four sets', () => {
  const half = { ...lift(plan('bench', 4), [set(225, 8, true)]), swappedFor: 'dips' };
  const s = session([half, lift(plan('dips', 4), [set(50, 10, true)])], ended);
  it('does not earn more weight', () => {
    const next = buildExercises({ plans: [plan('bench', 4)], sessions: [s], unit: 'lb', settings: DEFAULT_LIFTING })[0]!;
    expect(next.reason).toBe('add-reps');
    expect(next.exercise.sets.at(-1)!.weightKg).toBeCloseTo(lb(225));
  });
  it('is one swap, not removed sets and a new lift', () => {
    expect(routineChanges(s, routine('r', [plan('bench', 4)]))).toEqual([
      expect.objectContaining({ kind: 'swapped', key: 'bench' }),
    ]);
  });
});

it('warms up first in a superset, then alternates and rests after the pair', () => {
  const warm = [set(45, 10, false, 'warmup'), set(135, 5, false, 'warmup')];
  let s = session([
    lift(plan('bench', 2, { superset: 'a' }), [...warm, set(225, 8, false), set(225, 8, false)]),
    lift(plan('row', 2, { superset: 'a' }), [set(135, 8, false), set(135, 8, false)]),
  ]);
  const order: string[] = [];
  const rests: number[] = [];
  for (let at = currentSet(s); at; at = currentSet(s)) {
    order.push(`${at.exercise}.${at.set}`);
    s = finishSet(s, at, DEFAULT_LIFTING, NOW);
    rests.push(s.rest ? (Date.parse(s.rest.endsAt) - NOW) / 1000 : 0);
  }
  expect(order).toEqual(['0.0', '0.1', '0.2', '1.0', '0.3', '1.1']);
  const { warmupRestSec: w, restSec } = DEFAULT_LIFTING;
  expect(rests).toEqual([w, w, 0, restSec.compound, 0, 0]);
});

it('makes a set that is opened again the current one', () => {
  const s = session(
    [
      lift(plan('bench', 2), [set(225, 8, true), set(225, 8, true)]),
      lift(plan('row', 2), [set(135, 8, true), set(135, 8, false)]),
    ],
    { lastSet: { exercise: 1, set: 0 } },
  );
  const open = reopenSet(s, { exercise: 0, set: 1 });
  expect(currentSet(open)).toEqual({ exercise: 0, set: 1 });
  expect(currentSet(finishSet(open, { exercise: 0, set: 1 }, DEFAULT_LIFTING, NOW))).toEqual({ exercise: 1, set: 1 });
});

it("does not skip a day when the open workout's routine was deleted", () => {
  const s = session([lift(plan('bench', 1), [set(225, 8, true)])]);
  const left = program({ days: ['q'] });
  expect(finishSession(s, [left], [routine('q', [plan('row', 1)])], NOW).program).toBeNull();
});

it("names the next block week's sets, and the deload", () => {
  const r = routine('r', [plan('bench', 4)]);
  const at = (week: number, sets: number) =>
    session(
      [
        lift(
          plan('bench', sets),
          Array.from({ length: sets }, () => set(225, 7, true)),
        ),
      ],
      {
        ...ended,
        program: { programId: 'p', routineId: 'r', dayIndex: 0, week, deload: false },
      },
    );
  const block = (week: number) => program({ kind: 'block', block: { weeks: 6, week, done: [] } });
  const build = (week: number) =>
    buildExercises({
      plans: r.exercises,
      sessions: [at(week, 4)],
      unit: 'lb',
      settings: DEFAULT_LIFTING,
      block: { weeks: 6, week: week + 1, done: [] },
    })[0]!;
  for (const week of [1, 5]) {
    const planned = build(week).exercise.sets.filter((x) => x.kind !== 'warmup').length;
    const s = at(week, 4);
    const text = nextForMain(s, [s], 'lb', DEFAULT_LIFTING, r, block(week + 1))!.text;
    expect(text.split(',')).toHaveLength(planned);
  }
});
