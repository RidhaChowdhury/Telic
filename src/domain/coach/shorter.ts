import { estimateMinutes } from '../lifting/programEdit';
import type { ExercisePlan, LiftingSettings, LiftType } from '../lifting/types';

const SIZE: Readonly<Record<LiftType, number>> = { compound: 3, 'two-muscle': 2, isolation: 1 };
/** A big lift goes down to two sets before another big lift is left out. */
const FEWEST_SETS = 2;

/** A superset needs two. */
export const unpaired = (lifts: readonly ExercisePlan[]): ExercisePlan[] =>
  lifts.map((l) =>
    l.superset !== null && !lifts.some((o) => o !== l && o.superset === l.superset) ? { ...l, superset: null } : l,
  );

export const liftMinutes = (lifts: readonly ExercisePlan[], settings: LiftingSettings): number =>
  estimateMinutes(
    lifts,
    lifts.map((l) => l.sets),
    settings,
  );

/**
 * What of these lifts fits in so many minutes, the big ones first. Small lifts are left out before a bigger one loses a
 * set, and warm-ups are never cut. Empty when not even one set of the biggest lift fits.
 */
export function fitLifts(lifts: readonly ExercisePlan[], minutes: number, settings: LiftingSettings): ExercisePlan[] {
  // The biggest first, and of one size the earlier one: the last of this list is the first to go.
  const order = [...lifts].sort((a, b) => SIZE[b.liftType] - SIZE[a.liftType]);
  const sets = new Map(order.map((l) => [l.key, l.sets]));
  const kept = () => unpaired(lifts.filter((l) => sets.has(l.key)).map((l) => ({ ...l, sets: sets.get(l.key)! })));
  const fits = () => liftMinutes(kept(), settings) <= minutes;
  const isTop = (l: ExercisePlan) => SIZE[l.liftType] === SIZE[order[0]!.liftType];
  const dropLast = () => sets.delete(order.filter((l) => sets.has(l.key)).at(-1)!.key);
  const takeSet = (fewest: number): boolean => {
    // From the lift with the most sets, the later one first.
    const most = order
      .filter((l) => (sets.get(l.key) ?? 0) > fewest)
      .sort((a, b) => sets.get(a.key)! - sets.get(b.key)!)
      .at(-1);
    if (most) sets.set(most.key, sets.get(most.key)! - 1);
    return most !== undefined;
  };

  while (!fits() && order.some((l) => sets.has(l.key) && !isTop(l))) dropLast();
  while (!fits() && takeSet(FEWEST_SETS));
  while (!fits() && sets.size > 1) dropLast();
  while (!fits() && takeSet(1));
  if (!fits()) return [];
  // Leaving a lift out can free more time than was needed.
  for (const l of order) {
    while (sets.has(l.key) && sets.get(l.key)! < l.sets) {
      sets.set(l.key, sets.get(l.key)! + 1);
      if (!fits()) {
        sets.set(l.key, sets.get(l.key)! - 1);
        break;
      }
    }
  }
  return kept();
}
