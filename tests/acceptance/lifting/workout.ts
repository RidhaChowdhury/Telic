import {
  buildExercises,
  currentSet,
  DEFAULT_LIFTING,
  finishSession,
  planFor,
  shownLift,
  stopRest,
  tapDone,
  type Exercise,
  type ExercisePlan,
  type LiftType,
  type Routine,
} from '@/domain/lifting';
import { toKg, type LiftExercise, type LiftSet, type WeightUnit, type WorkoutSession } from '@/domain/log';

/** An invented workout for the acceptance tests of LIFT-101 to LIFT-145. The time and every id are fixed. */

export const SETTINGS = DEFAULT_LIFTING;
export const DAY = '2026-03-09';
export const START = '2026-03-09T17:00:00.000Z';
/** When every tap happens, unless a test says otherwise. */
export const NOW = Date.parse('2026-03-09T17:10:00.000Z');
export const seconds = (n: number) => n * 1000;
export const lb = (n: number) => toKg(n, 'lb');

export const plan = (
  name: string,
  sets = 2,
  over: Partial<ExercisePlan> = {},
  liftType: LiftType = 'two-muscle',
): ExercisePlan => {
  const exercise: Exercise = {
    id: `lib-${name}`,
    name,
    liftType,
    equipment: 'barbell',
    lowerBody: false,
    primaryMuscles: [],
    secondaryMuscles: [],
  };
  return { ...planFor(exercise, `key-${name}`, sets), warmups: 0, ...over };
};

export const work = (over: Partial<LiftSet> = {}): LiftSet => ({
  weightKg: lb(100),
  reps: 8,
  done: false,
  kind: 'work',
  rir: null,
  ...over,
});
export const warmup = (): LiftSet => work({ weightKg: lb(45), reps: 10, kind: 'warmup' });

/** One lift with sets that are filled in and not done. Lifts with the same `superset` alternate. */
export function lift(name: string, sets: LiftSet[] = [work(), work()], superset: string | null = null): LiftExercise {
  const p = plan(name, sets.filter((s) => s.kind !== 'warmup').length, { superset });
  return { name, exerciseId: p.exerciseId, plan: p, sets };
}

export const workout = (exercises: readonly LiftExercise[], over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'today',
  kind: 'lift',
  title: 'Upper',
  day: DAY,
  startedAt: START,
  endedAt: null,
  exercises,
  run: null,
  mobility: null,
  notes: '',
  rest: null,
  ...over,
});

/** Bench, Row, Dips and Curl, two sets each. */
export const fourLifts = () => workout([lift('Bench'), lift('Row'), lift('Dips'), lift('Curl')]);

export const routine = (exercises: readonly ExercisePlan[]): Routine => ({ id: 'upper', name: 'Upper', exercises, order: 0 });

/** A workout started from a routine, as the start screen builds it. */
export function startRoutine(
  r: Routine,
  sessions: readonly WorkoutSession[] = [],
  { lighter = false, unit = 'lb', ...over }: Partial<WorkoutSession> & { lighter?: boolean; unit?: WeightUnit } = {},
): WorkoutSession {
  const built = buildExercises({ plans: r.exercises, sessions, unit, settings: SETTINGS, lighter });
  return workout(
    built.map((b) => b.exercise),
    {
      program: { programId: null, routineId: r.id, dayIndex: null, week: null, deload: false, ...(lighter ? { lighter } : {}) },
      ...over,
    },
  );
}

// ----- what a person does ---------------------------------------------------

/** Taps Done on the set that is due, and lets the rest run. */
export function tapDoneOnce(s: WorkoutSession, nowMs = NOW): WorkoutSession {
  const at = currentSet(s)!;
  const set = s.exercises[at.exercise]!.sets[at.set]!;
  return tapDone(s, at, set.dropping ? 'drop' : 'set', SETTINGS, nowMs)!;
}

/** Does the next `count` sets, whatever they are, and skips every rest. */
export const doSets = (s: WorkoutSession, count: number): WorkoutSession =>
  Array.from({ length: count }).reduce<WorkoutSession>((x) => stopRest(tapDoneOnce(x)), s);

export const finish = (s: WorkoutSession, nowMs = NOW): WorkoutSession => finishSession(s, [], [], nowMs).session;

// ----- what a person sees ---------------------------------------------------

export const names = (s: WorkoutSession) => s.exercises.map((e) => e.name);
export const indexOf = (s: WorkoutSession, name: string) => names(s).indexOf(name);
/** The lift on screen. `lookingAt` is one the person opened from the bar. */
export const onScreen = (s: WorkoutSession, lookingAt?: string) =>
  s.exercises[shownLift(s, lookingAt === undefined ? null : `key-${lookingAt}`)]?.name;
/** The lift whose set is next, for the screen, the Lock Screen and the rest alert. */
export const due = (s: WorkoutSession) => {
  const at = currentSet(s);
  return at && s.exercises[at.exercise]!.name;
};
/** The lift the rest belongs to. */
export const restingFrom = (s: WorkoutSession) => (s.rest ? s.exercises[s.rest.afterExercise]!.name : null);
/** The lifts in the order their sets come up, until nothing is left. */
export function order(s: WorkoutSession): string[] {
  const out: string[] = [];
  for (let x = s; due(x) !== null; x = doSets(x, 1)) out.push(due(x)!);
  return out;
}
