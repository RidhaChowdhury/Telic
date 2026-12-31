import { toKg, type LiftExercise, type LiftSet, type WeightUnit, type WorkoutSession } from '../log';
import { heldTargets, lighterSets, type BuiltReason } from './lighter';
import { blockPhase, blockSets, DELOAD_WEIGHT } from './programs';
import { nextTargets, workSets, type Target } from './progression';
import type { BlockProgress, ExercisePlan, LiftingSettings } from './types';
import { warmupCounts, warmupSets } from './warmups';
import { floorLoadable, inUnit } from './weights';

export * from './lighter';

export const normalName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Same lift? By library id when both have one, else by name (sessions logged before the library existed). */
export function sameExercise(a: { exerciseId?: string; name: string }, b: { exerciseId?: string; name: string }): boolean {
  if (a.exerciseId && b.exerciseId) return a.exerciseId === b.exerciseId;
  return normalName(a.name) === normalName(b.name);
}

export interface PastExercise {
  readonly session: WorkoutSession;
  readonly exercise: LiftExercise;
}

/** Finished sessions where the lift had at least one done work set, newest first. */
export function pastFor(
  sessions: readonly WorkoutSession[],
  ref: { exerciseId?: string; name: string },
  opts: { excludeId?: string; includeDeloads?: boolean } = {},
): PastExercise[] {
  return sessions
    .filter(
      (s) =>
        s.kind === 'lift' &&
        s.endedAt !== null &&
        s.id !== opts.excludeId &&
        (opts.includeDeloads || !(s.program?.deload || s.program?.lighter)),
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .flatMap((session) =>
      session.exercises
        .filter((e) => sameExercise(e, ref) && workSets(e.sets).some((x) => x.done))
        .map((exercise) => ({ session, exercise })),
    );
}

/** Fewer work sets than were planned then and are planned now: a lift swapped away, or sets removed, part way. */
export function cutShort(past: LiftExercise, plan: ExercisePlan): boolean {
  return past.plan !== undefined && workSets(past.sets).length < Math.min(past.plan.sets, plan.sets);
}

export interface BuildArgs {
  readonly plans: readonly ExercisePlan[];
  readonly sessions: readonly WorkoutSession[];
  readonly unit: WeightUnit;
  readonly settings: LiftingSettings;
  readonly block?: BlockProgress | null;
  /** The lighter version: one set less on each lift, at the weights and reps of last time. */
  readonly lighter?: boolean;
  /** The weights and reps of last time, with every set of the plan. For a lift that is added to a lighter workout. */
  readonly hold?: boolean;
}

/**
 * A held set asks for no more reps than the same set of the full workout. Only where the full one goes up in weight does it
 * keep more reps, and not in the easy week either: there both have less weight.
 */
const noMoreReps = (held: Target, full: Target, deload: boolean): Target =>
  held.reps !== null && full.reps !== null && (deload || held.weightKg === full.weightKg)
    ? { ...held, reps: Math.min(held.reps, full.reps) }
    : held;

export interface BuiltExercise {
  readonly exercise: LiftExercise;
  /** Why today's target is what it is, for the line above the sets. */
  readonly reason: BuiltReason;
}

/** The exercises of a session: warm-ups and today's targets filled in, nothing ticked. */
export function buildExercises({
  plans,
  sessions,
  unit,
  settings,
  block = null,
  lighter = false,
  hold = lighter,
}: BuildArgs): BuiltExercise[] {
  const counts = blockSets(
    plans.map((p) => p.sets),
    block,
  ).map((n) => (lighter ? lighterSets(n) : n));
  const warmups = warmupCounts(plans);
  const deload = block !== null && blockPhase(block) === 'deload';
  return plans.map((plan, i) => {
    const past = pastFor(sessions, plan)[0]?.exercise ?? null;
    const full = nextTargets(plan, past?.sets ?? null, unit, counts[i], past !== null && cutShort(past, plan));
    const held = hold && past !== null ? heldTargets(past.sets, counts[i]!) : null;
    const t = held ? { sets: held.map((s, k) => noMoreReps(s, full.sets[k]!, deload)), reason: 'held' as const } : full;
    const work: LiftSet[] = t.sets.map((s) => {
      const weightKg =
        deload && s.weightKg !== null
          ? // Never up, also when less than the empty bar was lifted.
            Math.min(
              s.weightKg,
              toKg(floorLoadable(inUnit(s.weightKg, unit) * DELOAD_WEIGHT, plan.equipment, settings, unit), unit),
            )
          : s.weightKg;
      return { weightKg, reps: s.reps, done: false, kind: 'work', rir: null };
    });
    return {
      exercise: {
        name: plan.name,
        exerciseId: plan.exerciseId,
        plan: { ...plan, sets: work.length, warmups: warmups[i]! },
        sets: withLastSet(
          [...warmupSets(warmups[i]!, topKg(work), plan, settings, unit), ...work],
          plan.lastSet,
          plan,
          settings,
          unit,
        ),
      },
      reason: deload && t.reason !== 'first-time' ? 'deload' : t.reason,
    };
  });
}

/** Whether anything was lifted on a set: done, half way through a drop set, or done before it was opened again. */
export const wasLifted = (s: LiftSet): boolean => s.done || ((!!s.dropping || !!s.reopened) && s.reps !== null);

/**
 * A set as it is saved when nothing more will be done on it. What was lifted is
 * a done set, without a drop that was not. A drop set cut short keeps its
 * style, so it does not look like a change to the routine.
 */
export function keepLifted(s: LiftSet): LiftSet {
  if (s.done || !wasLifted(s)) return s;
  const { dropping: _dropping, reopened, drop, ...set } = s;
  return { ...set, ...(reopened === 'drop' && drop && drop.reps !== null ? { drop } : {}), done: true };
}

/** A drop goes to this share of the set's weight, rounded down to what you can load. */
const DROP_SHARE = 0.8;

export function dropKg(
  weightKg: number | null,
  plan: Pick<ExercisePlan, 'equipment'> | undefined,
  settings: LiftingSettings,
  unit: WeightUnit,
): number | null {
  return weightKg === null
    ? null
    : toKg(floorLoadable(inUnit(weightKg, unit) * DROP_SHARE, plan?.equipment ?? '', settings, unit), unit);
}

/** The sets with the last work set made a drop set, a set to failure, or (undefined) a normal one. A finished set never changes. */
export function withLastSet(
  sets: readonly LiftSet[],
  style: LiftSet['style'],
  plan: Pick<ExercisePlan, 'equipment'> | undefined,
  settings: LiftingSettings,
  unit: WeightUnit,
): LiftSet[] {
  const at = sets.length - 1;
  return sets.map((s, i) => {
    if (i !== at || s.done || s.kind === 'warmup') return s;
    const { style: _style, drop: _drop, dropping, reopened, ...bare } = s;
    // The set itself was lifted already. The new second part was not.
    const plain: LiftSet = dropping || reopened ? { ...bare, reopened: 'set' } : bare;
    if (!style) return plain;
    return style === 'drop'
      ? { ...plain, style, drop: { weightKg: dropKg(s.weightKg, plan, settings, unit), reps: s.reps } }
      : { ...plain, style };
  });
}

/** Heaviest work set, planned or done. */
export function topKg(sets: readonly LiftSet[]): number | null {
  const w = workSets(sets).flatMap((s) => (s.weightKg === null ? [] : [s.weightKg]));
  return w.length ? Math.max(...w) : null;
}

/** Change the number of warm-ups mid-workout. Ticked ones stay. */
export function setWarmupCount(e: LiftExercise, count: number, settings: LiftingSettings, unit: WeightUnit): LiftExercise {
  if (!e.plan) return e;
  const done = e.sets.filter((s) => s.kind === 'warmup' && s.done);
  const fresh = warmupSets(count, topKg(e.sets), e.plan, settings, unit).slice(done.length);
  return { ...e, plan: { ...e.plan, warmups: done.length + fresh.length }, sets: [...done, ...fresh, ...workSets(e.sets)] };
}

/** Edit a set. Values typed into a work set also fill the empty ones after it (a lift done for the first time). */
export function editSet(
  e: LiftExercise,
  index: number,
  patch: Partial<LiftSet>,
  settings: LiftingSettings,
  unit: WeightUnit,
): LiftExercise {
  const before = topKg(e.sets);
  let sets = e.sets.map((s, i) => (i === index ? { ...s, ...patch } : s));
  const changed = sets[index]!;
  if (changed.kind !== 'warmup') {
    sets = sets.map((s, i) =>
      i > index && !wasLifted(s) && s.kind !== 'warmup'
        ? { ...s, weightKg: s.weightKg ?? changed.weightKg, reps: s.reps ?? changed.reps }
        : s,
    );
    // Warm-ups had nothing to ramp to until now.
    if (e.plan && before === null && topKg(sets) !== null && !sets.some((s) => s.kind === 'warmup' && s.done)) {
      const count = sets.filter((s) => s.kind === 'warmup').length;
      sets = [...warmupSets(count, topKg(sets), e.plan, settings, unit), ...workSets(sets)];
    }
  }
  return { ...e, sets };
}

export interface SetRef {
  readonly exercise: number;
  readonly set: number;
}

/** The first set still to do, or -1. A skipped lift has none. */
export const firstOpen = (e: LiftExercise) => (e.skipped ? -1 : e.sets.findIndex((s) => !s.done));
const isWarm = (e: LiftExercise, set: number) => e.sets[set]?.kind === 'warmup';
/** Work sets done. Warm-ups never take part in a superset's rounds. */
const doneCount = (e: LiftExercise) => workSets(e.sets).filter((s) => s.done).length;

/** Exercises supersetted with this one, itself included, in order. */
export function linkedWith(exercises: readonly LiftExercise[], i: number): number[] {
  const g = exercises[i]?.plan?.superset ?? null;
  return g === null ? [i] : exercises.map((_, k) => k).filter((k) => exercises[k]!.plan?.superset === g);
}

/** The set to do now. After ticking a set, pass it: supersets warm up first and then alternate, other lifts finish first. */
export function nextSet(exercises: readonly LiftExercise[], after: SetRef | null = null): SetRef | null {
  if (after && exercises[after.exercise]) {
    const open = linkedWith(exercises, after.exercise).filter((k) => firstOpen(exercises[k]!) >= 0);
    if (open.length) {
      const warm = open.find((k) => isWarm(exercises[k]!, firstOpen(exercises[k]!)));
      if (warm !== undefined) return { exercise: warm, set: firstOpen(exercises[warm]!) };
      const least = Math.min(...open.map((k) => doneCount(exercises[k]!)));
      const k = open.find((m) => doneCount(exercises[m]!) === least)!;
      return { exercise: k, set: firstOpen(exercises[k]!) };
    }
  }
  // A lift that was put off comes back as soon as the one done instead is finished.
  const back = after ? exercises.findIndex((e) => e.later && firstOpen(e) >= 0) : -1;
  const from = back >= 0 ? back : after ? after.exercise : 0;
  for (let n = 0; n < exercises.length; n++) {
    const k = (from + n) % exercises.length;
    // Start a superset from its first lift, after both have warmed up.
    const open = linkedWith(exercises, k).filter((m) => firstOpen(exercises[m]!) >= 0);
    const at = open.find((m) => isWarm(exercises[m]!, firstOpen(exercises[m]!))) ?? open[0];
    if (at !== undefined) return { exercise: at, set: firstOpen(exercises[at]!) };
  }
  return null;
}

/** Seconds to rest after ticking `done`: 0 in the middle of a superset round and after the last set. */
export function restAfter(exercises: readonly LiftExercise[], done: SetRef, settings: LiftingSettings): number {
  const next = nextSet(exercises, done);
  const e = exercises[done.exercise];
  if (!next || !e) return 0;
  if (isWarm(e, done.set)) return settings.warmupRestSec;
  const midRound =
    next.exercise !== done.exercise &&
    linkedWith(exercises, done.exercise).includes(next.exercise) &&
    doneCount(exercises[next.exercise]!) < doneCount(e);
  if (midRound) return 0;
  return e.plan?.restSec ?? settings.restSec[e.plan?.liftType ?? 'two-muscle'];
}
