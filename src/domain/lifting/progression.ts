import type { LiftSet, WeightUnit } from '../log';
import type { ExercisePlan } from './types';
import { addInUnit, inUnit, kindOf } from './weights';

/** 3 means "3 or more could have been done". */
export const EASY_RIR = 3;

export type TargetReason = 'first-time' | 'add-reps' | 'add-weight' | 'big-jump' | 'rebuild' | 'deload';

export interface Target {
  readonly weightKg: number | null;
  readonly reps: number | null;
}

export interface Targets {
  readonly sets: readonly Target[];
  readonly reason: TargetReason;
}

export const isWarmup = (s: LiftSet) => s.kind === 'warmup';
export const workSets = (sets: readonly LiftSet[]) => sets.filter((s) => !isWarmup(s));

const isLowerBarbell = (p: Pick<ExercisePlan, 'equipment' | 'lowerBody'>) =>
  p.lowerBody && (p.equipment === 'barbell' || p.equipment === 'trap_bar');

/** Weight added when every set tops the range, in the user's unit. */
export function stepFor(plan: ExercisePlan, unit: WeightUnit): number {
  if (plan.stepKg !== null) return inUnit(plan.stepKg, unit);
  // A pin stack goes up a whole plate of it.
  const big = isLowerBarbell(plan) || kindOf(plan.equipment) === 'stack';
  return unit === 'lb' ? (big ? 10 : 5) : big ? 5 : 2.5;
}

/**
 * Double progression: add a rep to each set until every set tops the range,
 * then add weight and go back to the bottom. `last` is every work set planned
 * last time, done or not, so a cut-short workout never earns a weight jump.
 * `cutShort` says so when the sets left undone are no longer in the list.
 */
export function nextTargets(
  plan: ExercisePlan,
  last: readonly LiftSet[] | null,
  unit: WeightUnit,
  count = plan.sets,
  cutShort = false,
): Targets {
  const planned = last ? workSets(last) : [];
  const done = planned.filter((s) => s.done && s.reps !== null);
  if (done.length === 0) {
    return { sets: Array.from({ length: count }, () => ({ weightKg: null, reps: null })), reason: 'first-time' };
  }

  const { repMin, repMax } = plan;
  const topped = !cutShort && done.length === planned.length && done.every((s) => s.reps! >= repMax);
  const loaded = done.every((s) => s.weightKg !== null && s.weightKg > 0);
  // Copy the last set for any extra sets a block week adds.
  const from = Array.from({ length: count }, (_, i) => done[Math.min(i, done.length - 1)]!);

  if (topped && loaded) {
    const rir = done[done.length - 1]!.rir ?? null;
    const easy = rir !== null && rir >= EASY_RIR;
    const usual = stepFor(plan, unit);
    const step = easy ? Math.max(usual, unit === 'lb' ? 10 : 5) : usual;
    return {
      sets: from.map((s) => ({ weightKg: addInUnit(s.weightKg!, step, unit), reps: repMin })),
      reason: step > usual ? 'big-jump' : 'add-weight',
    };
  }

  const sets = from.map((s) => {
    const reps = s.reps!;
    // Without added weight there is nothing to go up in but reps.
    const next = reps < repMin ? repMin : loaded ? Math.min(reps + 1, repMax) : reps + 1;
    return { weightKg: s.weightKg, reps: next };
  });
  return { sets, reason: done.some((s) => s.reps! < repMin) ? 'rebuild' : 'add-reps' };
}
