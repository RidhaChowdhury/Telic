import { planFor, type Exercise, type ExercisePlan } from '../lifting/types';

/**
 * What there is on a trip. A hotel gym is taken to have no cables or barbell (docs/specs/gyms.md), because a lift without
 * its kit cannot be done, and a lift with a dumbbell can be done almost anywhere. The order is the order of choice.
 */
export const TRIP_KIT = { hotel: ['dumbbell', 'bodyweight'], none: ['bodyweight'] } as const;

export interface Swap {
  readonly library: readonly Exercise[];
  readonly kit: readonly string[];
  /** Nothing that works one of these is brought in: something hurts there. */
  readonly sore: ReadonlySet<string>;
}

/** The lift that stands in for one without its kit: same main muscle, same kind of lift when there is one. */
function standIn(plan: ExercisePlan, { library, kit, sore }: Swap, taken: ReadonlySet<string>): Exercise | null {
  const muscle = library.find((e) => e.id === plan.exerciseId)?.primaryMuscles[0];
  if (muscle === undefined) return null;
  const rank = (e: Exercise) => (e.liftType === plan.liftType ? 0 : 10) + (e.custom ? 5 : 0) + kit.indexOf(e.equipment);
  const fits = library.filter(
    (e) =>
      kit.includes(e.equipment) &&
      e.primaryMuscles[0] === muscle &&
      !taken.has(e.id) &&
      ![...e.primaryMuscles, ...e.secondaryMuscles].some((m) => sore.has(m)),
  );
  return fits.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** The lifts as they can be done there, with their sets. One that nothing can stand in for is left out. */
export function forTrip(lifts: readonly ExercisePlan[], swap: Swap): ExercisePlan[] {
  const taken = new Set(lifts.map((l) => l.exerciseId));
  return lifts.flatMap((l) => {
    if (swap.kit.includes(l.equipment)) return [l];
    const other = standIn(l, swap, taken);
    if (!other) return [];
    taken.add(other.id);
    return [{ ...planFor(other, l.key, l.sets), superset: l.superset }];
  });
}
