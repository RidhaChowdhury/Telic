import type { LiftExercise, LiftSet, WeightUnit, WorkoutSession } from '../log';
import { workSets } from './progression';
import { editSet, setWarmupCount, type SetRef } from './session';
import type { LiftingSettings } from './types';

/**
 * Pure edits to the open workout. The session remembers positions in three
 * places (rest.afterExercise/afterSet and lastSet), so every edit that moves
 * or removes something fixes or clears them.
 */

type Pos = { readonly exercise: number; readonly set: number };

/** Applies `move` to the remembered positions. Returning null drops the position (and any rest tied to it). */
function remember(s: WorkoutSession, move: (p: Pos) => Pos | null): Pick<WorkoutSession, 'rest' | 'lastSet'> {
  const rest = s.rest ?? null;
  const at = rest ? move({ exercise: rest.afterExercise, set: rest.afterSet }) : null;
  const last = s.lastSet ? move(s.lastSet) : null;
  return {
    rest: rest && at ? { ...rest, afterExercise: at.exercise, afterSet: at.set } : null,
    lastSet: last,
  };
}

const withExercise = (s: WorkoutSession, i: number, change: (e: LiftExercise) => LiftExercise): WorkoutSession => ({
  ...s,
  exercises: s.exercises.map((e, k) => (k === i ? change(e) : e)),
});

/** Keeps `plan.sets` equal to the number of work sets. */
const counted = (e: LiftExercise): LiftExercise => (e.plan ? { ...e, plan: { ...e.plan, sets: workSets(e.sets).length } } : e);

/** Another work set after the last one, copying its weight and reps. */
export function addSet(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  return withExercise(s, exercise, (e) => {
    const last = workSets(e.sets).at(-1);
    const added: LiftSet = { weightKg: last?.weightKg ?? null, reps: last?.reps ?? null, done: false, kind: 'work', rir: null };
    return counted({ ...e, sets: [...e.sets, added] });
  });
}

/** Removes one set. The only work set left stays. */
export function removeSet(s: WorkoutSession, exercise: number, set: number): WorkoutSession {
  const e = s.exercises[exercise];
  const target = e?.sets[set];
  if (!e || !target) return s;
  if (target.kind !== 'warmup' && workSets(e.sets).length <= 1) return s;
  const out = withExercise(s, exercise, (x) => counted({ ...x, sets: x.sets.filter((_, j) => j !== set) }));
  return {
    ...out,
    ...remember(s, (p) => {
      if (p.exercise !== exercise || p.set < set) return p;
      return p.set === set ? null : { exercise, set: p.set - 1 };
    }),
  };
}

/** The last work set of an exercise, whether or not it was done. */
export function removeLastSet(s: WorkoutSession, exercise: number): WorkoutSession {
  const e = s.exercises[exercise];
  if (!e) return s;
  const at = e.sets.map((x, j) => (x.kind === 'warmup' ? -1 : j)).filter((j) => j >= 0).at(-1);
  return at === undefined ? s : removeSet(s, exercise, at);
}

/** A group of one is not a superset. */
function tidy(exercises: readonly LiftExercise[]): LiftExercise[] {
  return exercises.map((e) => {
    const g = e.plan?.superset ?? null;
    if (g === null || !e.plan) return e;
    return exercises.filter((x) => x.plan?.superset === g).length > 1 ? e : { ...e, plan: { ...e.plan, superset: null } };
  });
}

export function removeExercise(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  const out = { ...s, exercises: tidy(s.exercises.filter((_, i) => i !== exercise)) };
  return {
    ...out,
    ...remember(s, (p) => (p.exercise === exercise ? null : p.exercise > exercise ? { ...p, exercise: p.exercise - 1 } : p)),
  };
}

/** One place up (-1) or down (1). */
export function moveExercise(s: WorkoutSession, exercise: number, delta: -1 | 1): WorkoutSession {
  const to = exercise + delta;
  if (!s.exercises[exercise] || !s.exercises[to]) return s;
  const exercises = s.exercises.slice();
  [exercises[exercise], exercises[to]] = [exercises[to]!, exercises[exercise]!];
  return {
    ...s,
    exercises,
    ...remember(s, (p) => (p.exercise === exercise ? { ...p, exercise: to } : p.exercise === to ? { ...p, exercise } : p)),
  };
}

/** Links an exercise with the one under it, so they alternate. Both leave any other pair they were in. */
export function linkWithNext(s: WorkoutSession, exercise: number): WorkoutSession {
  const a = s.exercises[exercise];
  const b = s.exercises[exercise + 1];
  if (!a?.plan || !b?.plan) return s;
  const group = `ss-${a.plan.key}`;
  const left = [a.plan.superset, b.plan.superset].filter((g) => g !== null);
  const exercises = s.exercises.map((e, i) => {
    if (!e.plan) return e;
    if (i === exercise || i === exercise + 1) return { ...e, plan: { ...e.plan, superset: group } };
    return e.plan.superset !== null && left.includes(e.plan.superset) ? withoutGroup(e) : e;
  });
  return { ...s, exercises };
}

const withoutGroup = (e: LiftExercise): LiftExercise => (e.plan ? { ...e, plan: { ...e.plan, superset: null } } : e);

/** Takes an exercise out of its superset. The partner stays alone, which is no superset. */
export function unlink(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  return { ...s, exercises: tidy(s.exercises.map((e, i) => (i === exercise ? withoutGroup(e) : e))) };
}

/**
 * Sets a weight. Later sets that are not done and had the old weight follow,
 * because you rarely change just one. Done sets never change.
 */
export function changeWeight(
  s: WorkoutSession,
  at: SetRef,
  weightKg: number | null,
  settings: LiftingSettings,
  unit: WeightUnit,
): WorkoutSession {
  const e = s.exercises[at.exercise];
  const old = e?.sets[at.set]?.weightKg ?? null;
  if (!e || !e.sets[at.set]) return s;
  const edited = editSet(e, at.set, { weightKg }, settings, unit);
  const warmup = e.sets[at.set]!.kind === 'warmup';
  const follow = (x: LiftSet, j: number) =>
    !warmup && old !== null && j > at.set && !x.done && x.kind !== 'warmup' && x.weightKg !== null && Math.abs(x.weightKg - old) < 1e-6;
  return withExercise(s, at.exercise, () => ({ ...edited, sets: edited.sets.map((x, j) => (follow(x, j) ? { ...x, weightKg } : x)) }));
}

/** Changes reps. Empty sets after a work set take the same reps (a lift done for the first time). */
export function changeReps(s: WorkoutSession, at: SetRef, reps: number | null, settings: LiftingSettings, unit: WeightUnit): WorkoutSession {
  const e = s.exercises[at.exercise];
  if (!e?.sets[at.set]) return s;
  return withExercise(s, at.exercise, () => editSet(e, at.set, { reps }, settings, unit));
}

/** Reps left in reserve, 0 to 4. Null clears it. */
export function setEffort(s: WorkoutSession, at: SetRef, rir: number | null): WorkoutSession {
  if (!s.exercises[at.exercise]?.sets[at.set]) return s;
  return withExercise(s, at.exercise, (e) => ({ ...e, sets: e.sets.map((x, j) => (j === at.set ? { ...x, rir } : x)) }));
}

/**
 * Changes how many warm-ups an exercise has. Warm-ups that are done stay, so
 * work sets move to new positions; the remembered positions move with them.
 */
export function changeWarmups(s: WorkoutSession, exercise: number, count: number, settings: LiftingSettings, unit: WeightUnit): WorkoutSession {
  const before = s.exercises[exercise];
  if (!before?.plan) return s;
  const after = setWarmupCount(before, count, settings, unit);
  // The new order is: warm-ups that are done, new warm-ups, work sets.
  const doneWarm = before.sets.flatMap((x, j) => (x.kind === 'warmup' && x.done ? [j] : []));
  const workAt = before.sets.flatMap((x, j) => (x.kind === 'warmup' ? [] : [j]));
  const newWarm = after.sets.filter((x) => x.kind === 'warmup').length;
  const moved = (j: number): number | null => {
    if (doneWarm.includes(j)) return doneWarm.indexOf(j);
    const w = workAt.indexOf(j);
    return w >= 0 ? newWarm + w : null;
  };
  return {
    ...withExercise(s, exercise, () => after),
    ...remember(s, (p) => {
      if (p.exercise !== exercise) return p;
      const to = moved(p.set);
      return to === null ? null : { exercise, set: to };
    }),
  };
}
