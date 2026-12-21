import { toKg, type LiftExercise, type LiftSet, type WeightUnit, type WorkoutSession } from '../log';
import { blockPhase, blockSets, DELOAD_WEIGHT } from './programs';
import { nextTargets, workSets, type TargetReason } from './progression';
import type { BlockProgress, ExercisePlan, LiftingSettings } from './types';
import { warmupCounts, warmupSets } from './warmups';
import { floorLoadable, inUnit } from './weights';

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
    .filter((s) => s.kind === 'lift' && s.endedAt !== null && s.id !== opts.excludeId && (opts.includeDeloads || !s.program?.deload))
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
}

export interface BuiltExercise {
  readonly exercise: LiftExercise;
  /** Why today's target is what it is, for the line above the sets. */
  readonly reason: TargetReason;
}

/** The exercises of a session: warm-ups and today's targets filled in, nothing ticked. */
export function buildExercises({ plans, sessions, unit, settings, block = null }: BuildArgs): BuiltExercise[] {
  const counts = blockSets(
    plans.map((p) => p.sets),
    block,
  );
  const warmups = warmupCounts(plans);
  const deload = block !== null && blockPhase(block) === 'deload';
  return plans.map((plan, i) => {
    const past = pastFor(sessions, plan)[0]?.exercise ?? null;
    const t = nextTargets(plan, past?.sets ?? null, unit, counts[i], past !== null && cutShort(past, plan));
    const work: LiftSet[] = t.sets.map((s) => {
      const weightKg =
        deload && s.weightKg !== null
          ? toKg(floorLoadable(inUnit(s.weightKg, unit) * DELOAD_WEIGHT, plan.equipment, settings, unit), unit)
          : s.weightKg;
      return { weightKg, reps: s.reps, done: false, kind: 'work', rir: null };
    });
    return {
      exercise: {
        name: plan.name,
        exerciseId: plan.exerciseId,
        plan: { ...plan, sets: work.length, warmups: warmups[i]! },
        sets: [...warmupSets(warmups[i]!, topKg(work), plan, settings, unit), ...work],
      },
      reason: deload && t.reason !== 'first-time' ? 'deload' : t.reason,
    };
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
export function editSet(e: LiftExercise, index: number, patch: Partial<LiftSet>, settings: LiftingSettings, unit: WeightUnit): LiftExercise {
  const before = topKg(e.sets);
  let sets = e.sets.map((s, i) => (i === index ? { ...s, ...patch } : s));
  const changed = sets[index]!;
  if (changed.kind !== 'warmup') {
    sets = sets.map((s, i) =>
      i > index && !s.done && s.kind !== 'warmup'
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

const firstOpen = (e: LiftExercise) => e.sets.findIndex((s) => !s.done);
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
  const from = after ? after.exercise : 0;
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
