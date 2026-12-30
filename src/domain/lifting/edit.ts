import type { LiftExercise, LiftSet, SetStyle, WeightUnit, WorkoutSession } from '../log';
import { workSets } from './progression';
import { moveItem, REST_MAX_SEC, REST_STEP_SEC } from './routineEdit';
import { dropKg, editSet, keepLifted, setWarmupCount, wasLifted, withLastSet, type SetRef } from './session';
import type { LiftingSettings } from './types';

/**
 * Pure edits to the open workout. The session remembers positions in three
 * places (rest.afterExercise/afterSet and lastSet), so every edit that moves
 * or removes something fixes or clears them.
 */

type Pos = { readonly exercise: number; readonly set: number };

/** Applies `move` to the remembered positions. Returning null drops the position (and any rest tied to it). */
export function remember(s: WorkoutSession, move: (p: Pos) => Pos | null): Pick<WorkoutSession, 'rest' | 'lastSet'> {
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

/**
 * Another work set after the last one, copying its weight and reps. `plan.sets`
 * keeps what was planned, so the summary can tell what changed today.
 */
export function addSet(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  return withExercise(s, exercise, (e) => {
    const last = workSets(e.sets).at(-1);
    // The new last set is a normal one, whatever the one before it is.
    const added: LiftSet = { weightKg: last?.weightKg ?? null, reps: last?.reps ?? null, done: false, kind: 'work', rir: null };
    return { ...e, sets: [...e.sets, added] };
  });
}

/** Removes one set. The only work set left stays. */
export function removeSet(s: WorkoutSession, exercise: number, set: number): WorkoutSession {
  const e = s.exercises[exercise];
  const target = e?.sets[set];
  if (!e || !target) return s;
  if (target.kind !== 'warmup' && workSets(e.sets).length <= 1) return s;
  const out = withExercise(s, exercise, (x) => ({ ...x, sets: x.sets.filter((_, j) => j !== set) }));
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
  const at = e.sets
    .map((x, j) => (x.kind === 'warmup' ? -1 : j))
    .filter((j) => j >= 0)
    .at(-1);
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

/**
 * Puts another lift in the place of one. What was already lifted on the old one
 * stays in the workout, and the old one remembers which lift took over. The new
 * one is next.
 */
export function swapLift(s: WorkoutSession, exercise: number, added: readonly LiftExercise[]): WorkoutSession {
  const old = s.exercises[exercise];
  if (!old) return s;
  const key = added[0]?.plan?.key;
  const exercises = s.exercises.flatMap((e) => {
    // A second swap: the lift that started here now leads to the newest one.
    if (e !== old) return [old.plan && e.swappedFor === old.plan.key ? { ...e, swappedFor: key } : e];
    const kept = e.sets.filter(wasLifted).map(keepLifted);
    return kept.length ? [{ ...e, sets: kept, swappedFor: key }, ...added] : added;
  });
  // Positions move when a lift is swapped after some of its sets were done.
  return { ...s, exercises, upNext: key ?? null, rest: null, lastSet: null };
}

export function removeExercise(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  const out = { ...s, exercises: tidy(s.exercises.filter((_, i) => i !== exercise)) };
  return {
    ...out,
    ...remember(s, (p) => (p.exercise === exercise ? null : p.exercise > exercise ? { ...p, exercise: p.exercise - 1 } : p)),
  };
}

/** Lifts that move together: a superset's neighbours, or one lift alone. Positions, in order. */
export function units(exercises: readonly LiftExercise[]): number[][] {
  const out: number[][] = [];
  exercises.forEach((e, i) => {
    const group = e.plan?.superset ?? null;
    if (i > 0 && group !== null && exercises[i - 1]!.plan?.superset === group) out[out.length - 1]!.push(i);
    else out.push([i]);
  });
  return out;
}

/** Moves a unit to another place among the units. The rest and the last set stay with their lift. */
export function moveUnit(s: WorkoutSession, from: number, to: number): WorkoutSession {
  const all = units(s.exercises);
  if (from === to || !all[from] || !all[to]) return s;
  const order = moveItem(all, from, to).flat();
  return {
    ...s,
    exercises: order.map((i) => s.exercises[i]!),
    ...remember(s, (p) => ({ ...p, exercise: order.indexOf(p.exercise) })),
  };
}

/** Moves a lift, with its superset, one place earlier (-1) or later (1). */
export function moveLift(s: WorkoutSession, exercise: number, delta: -1 | 1): WorkoutSession {
  const from = units(s.exercises).findIndex((u) => u.includes(exercise));
  return moveUnit(s, from, from + delta);
}

/** Links an exercise with the one under it, so they alternate. Both leave any other pair they were in. */
export function linkWithNext(s: WorkoutSession, exercise: number): WorkoutSession {
  const a = s.exercises[exercise];
  const b = s.exercises[exercise + 1];
  if (!a?.plan || !b?.plan) return s;
  // Named after both: a removed lift that comes back must not mistake a newer superset for its own.
  const group = `ss-${a.plan.key}+${b.plan.key}`;
  const left = [a.plan.superset, b.plan.superset].filter((g) => g !== null);
  const exercises = s.exercises.map((e, i) => {
    if (!e.plan) return e;
    if (i === exercise || i === exercise + 1) return { ...e, plan: { ...e.plan, superset: group } };
    return e.plan.superset !== null && left.includes(e.plan.superset) ? withoutGroup(e) : e;
  });
  return { ...s, exercises };
}

/** Whether the lift after a superset's last lift can join it. */
export function canJoinNext(s: WorkoutSession, exercise: number): boolean {
  const group = s.exercises[exercise]?.plan?.superset ?? null;
  const next = s.exercises[exercise + 1];
  return group !== null && !!next?.plan && next.plan.superset === null;
}

/** Adds the lift after a superset to it. */
export function joinNext(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!canJoinNext(s, exercise)) return s;
  const superset = s.exercises[exercise]!.plan!.superset;
  return withExercise(s, exercise + 1, (e) => ({ ...e, plan: { ...e.plan!, superset } }));
}

const withoutGroup = (e: LiftExercise): LiftExercise => (e.plan ? { ...e, plan: { ...e.plan, superset: null } } : e);

/** Splits the superset a lift is in: every lift of it rests on its own again. */
export function unlink(s: WorkoutSession, exercise: number): WorkoutSession {
  const group = s.exercises[exercise]?.plan?.superset ?? null;
  if (group === null) return s;
  return { ...s, exercises: s.exercises.map((e) => (e.plan?.superset === group ? withoutGroup(e) : e)) };
}

/**
 * Sets a weight. Later sets that are not done and had the old weight follow,
 * because you rarely change just one. What was lifted never changes.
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
    !warmup &&
    old !== null &&
    j > at.set &&
    !wasLifted(x) &&
    x.kind !== 'warmup' &&
    x.weightKg !== null &&
    Math.abs(x.weightKg - old) < 1e-6;
  return withExercise(s, at.exercise, () => ({
    ...edited,
    sets: edited.sets.map((x, j) => redrop(follow(x, j) ? { ...x, weightKg } : x, e.sets[j])),
  }));

  /** A drop follows its set's weight until the drop itself is under way. */
  function redrop(x: LiftSet, was: LiftSet | undefined): LiftSet {
    if (!x.drop || x.done || x.dropping || x.weightKg === was?.weightKg) return x;
    return { ...x, drop: { ...x.drop, weightKg: dropKg(x.weightKg, e!.plan, settings, unit) } };
  }
}

/** Weight or reps of the second part of a drop set. */
export function changeDrop(
  s: WorkoutSession,
  at: SetRef,
  patch: { weightKg?: number | null; reps?: number | null },
): WorkoutSession {
  if (!s.exercises[at.exercise]?.sets[at.set]?.drop) return s;
  return withExercise(s, at.exercise, (e) => ({
    ...e,
    sets: e.sets.map((x, j) => (j === at.set ? { ...x, drop: { ...x.drop!, ...patch } } : x)),
  }));
}

/** Makes the last work set a drop set, a set to failure, or (null) a normal one. Does nothing once it is done. */
export function setLastSet(
  s: WorkoutSession,
  exercise: number,
  style: SetStyle | null,
  settings: LiftingSettings,
  unit: WeightUnit,
): WorkoutSession {
  const e = s.exercises[exercise];
  if (!e || (e.sets.at(-1)?.style ?? null) === style || e.sets.at(-1)?.done) return s;
  return withExercise(s, exercise, () => ({ ...e, sets: withLastSet(e.sets, style ?? undefined, e.plan, settings, unit) }));
}

/** Rest after this lift's sets, for this workout. A rest already running keeps its length. */
export function changeRest(s: WorkoutSession, exercise: number, sec: number): WorkoutSession {
  if (!s.exercises[exercise]?.plan) return s;
  const restSec = Math.min(REST_MAX_SEC, Math.max(REST_STEP_SEC, sec));
  return withExercise(s, exercise, (e) => ({ ...e, plan: { ...e.plan!, restSec } }));
}

/** What the user wrote about a lift. It shows every time the lift is done, until a newer one; blank clears it from now on. */
export function setNote(s: WorkoutSession, exercise: number, text: string): WorkoutSession {
  const e = s.exercises[exercise];
  if (!e || e.note === text.trim()) return s;
  return withExercise(s, exercise, () => ({ ...e, note: text.trim() }));
}

/** Changes reps. Empty sets after a work set take the same reps (a lift done for the first time). */
export function changeReps(
  s: WorkoutSession,
  at: SetRef,
  reps: number | null,
  settings: LiftingSettings,
  unit: WeightUnit,
): WorkoutSession {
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
export function changeWarmups(
  s: WorkoutSession,
  exercise: number,
  count: number,
  settings: LiftingSettings,
  unit: WeightUnit,
): WorkoutSession {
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
