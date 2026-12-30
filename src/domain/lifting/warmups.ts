import { toKg, type LiftSet, type WeightUnit } from '../log';
import type { ExercisePlan, LiftingSettings } from './types';
import { floorLoadable, inUnit, isBarbell } from './weights';

export const MAX_WARMUPS = 5;
export const DEFAULT_WARMUPS = 3;

/** Percent of today's top weight and reps, by how many warm-ups were asked for. 'bar' is the empty bar. */
const SCHEME: Readonly<Record<number, readonly (readonly [number | 'bar', number])[]>> = {
  0: [],
  1: [[60, 5]],
  2: [
    ['bar', 10],
    [70, 4],
  ],
  3: [
    ['bar', 10],
    [60, 5],
    [85, 3],
  ],
  4: [
    ['bar', 10],
    [50, 6],
    [70, 4],
    [85, 2],
  ],
  5: [
    ['bar', 10],
    [40, 6],
    [55, 5],
    [70, 3],
    [85, 2],
  ],
};

/** Lifts without a bar start here instead. */
const NO_BAR_PERCENT = 30;

/** How many warm-ups each exercise gets: its own number, or 3 for the first big compound. */
export function warmupCounts(plans: readonly ExercisePlan[]): number[] {
  const firstBig = plans.findIndex((p) => p.liftType === 'compound');
  return plans.map((p, i) => Math.min(MAX_WARMUPS, Math.max(0, p.warmups ?? (i === firstBig ? DEFAULT_WARMUPS : 0))));
}

/** The ramp to `topKg`, rounded down to weights you can load. Weights stay empty until there is a top weight. */
export function warmupSets(
  count: number,
  topKg: number | null,
  plan: Pick<ExercisePlan, 'equipment'>,
  rack: Pick<LiftingSettings, 'bar' | 'plates'>,
  unit: WeightUnit,
): LiftSet[] {
  const steps = SCHEME[Math.min(MAX_WARMUPS, Math.max(0, Math.round(count)))]!;
  return steps.map(([at, reps]) => {
    let weightKg: number | null = null;
    if (topKg !== null && topKg > 0) {
      const top = inUnit(topKg, unit);
      const target = at === 'bar' ? (isBarbell(plan) ? rack.bar[unit] : (top * NO_BAR_PERCENT) / 100) : (top * at) / 100;
      weightKg = toKg(Math.min(top, floorLoadable(target, plan.equipment, rack, unit)), unit);
    }
    return { weightKg, reps, done: false, kind: 'warmup', rir: null };
  });
}
