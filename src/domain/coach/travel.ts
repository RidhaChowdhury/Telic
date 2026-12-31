import { planFor, type Exercise, type ExercisePlan } from '../lifting/types';

/**
 * What there is on a trip. A hotel gym is taken to have no cables or barbell (docs/specs/gyms.md), because a lift without
 * its kit cannot be done, and a lift with a dumbbell can be done almost anywhere. The order is the order of choice.
 */
export const TRIP_KIT = { hotel: ['dumbbell', 'bodyweight'], none: ['bodyweight'] } as const;

export interface Swap {
  readonly library: readonly Exercise[];
  readonly kit: readonly string[];
  /** Whether a lift loads what hurts. Such a one is never brought in. */
  readonly hurts: (lift: Exercise) => boolean;
}

/**
 * The only lifts that are ever brought in: plain ones. Nothing explosive or that loads a rounded back, and on one arm only
 * the row with a hand on a bench, for when the other rows are in the workout already. The library has no difficulty to go
 * by. In order of choice.
 */
export const STAND_INS: readonly string[] = [
  // Chest, then what is pushed overhead or to the side.
  'db-bench-press',
  'dumbbell-floor-press',
  'incline-db-press',
  'db-fly',
  'push-up',
  'incline-push-ups',
  'knee-push-ups',
  'wall-push-ups',
  'diamond-push-ups',
  'close-grip-push-ups',
  'dumbbell-shoulder-press',
  'seated-db-press',
  'bodyweight-overhead-press',
  'lateral-raise',
  'seated-dumbbell-lateral-raise',
  'bodyweight-lateral-raise',
  'rear-delt-fly',
  // Back and arms.
  'bent-over-db-row',
  'chest-supported-db-row',
  'single-arm-db-row',
  'db-shrug',
  'overhead-tricep-extension',
  'lying-tricep-extension',
  'tricep-kickback',
  'bicep-curl',
  'hammer-curl',
  'seated-dumbbell-curl',
  'wrist-curl',
  // Legs.
  'db-goblet-squat',
  'dumbbell-split-squat',
  'db-lunge',
  'dumbbell-hip-thrust',
  'dumbbell-romanian-deadlift',
  'dumbbell-deadlift',
  'bodyweight-squat',
  'split-squat',
  'lunge',
  'glute-bridge',
  'bodyweight-good-morning',
  'bird-dog',
  'superman',
  'side-lying-hip-abduction',
  'side-lying-hip-adduction',
  'clamshells',
  'dumbbell-calf-raise',
  'bodyweight-calf-raise',
  'single-leg-calf-raise',
  // Trunk.
  'crunches',
  'dead-bug',
  'plank',
  'side-plank',
  'lying-leg-raise',
];

/** Filed in the library as body weight, and done only on gym apparatus. */
const APPARATUS: readonly string[] = [
  'back-extension',
  'hyperextension-hold-bench',
  'captains-chair-knee-raise',
  'captains-chair-leg-raise',
  'decline-crunch',
  'dragon-flag',
];
/** These are done on a bench. A hotel gym has one, and a trip without a gym may not. */
const ON_A_BENCH: readonly string[] = ['bench-dips', 'bench-leg-pull-in', 'triceps-dip-hold-bench', 'bench-decline-plank-hold'];

const canDo = ({ exerciseId, equipment }: ExercisePlan, kit: readonly string[]) =>
  kit.includes(equipment) && !APPARATUS.includes(exerciseId) && (kit.includes('dumbbell') || !ON_A_BENCH.includes(exerciseId));

/**
 * The lift that stands in for one without its kit: same main muscle, same kind of lift when there is one, and of those the
 * one of the same name. A lift for one muscle is only replaced by another such: with none, nothing comes in, because a squat
 * or a deadlift in place of a leg machine would load far more than was planned.
 */
function standIn(plan: ExercisePlan, { library, kit, hurts }: Swap, taken: ReadonlySet<string>): Exercise | null {
  const muscle = library.find((e) => e.id === plan.exerciseId)?.primaryMuscles[0];
  if (muscle === undefined) return null;
  // A plain lift that works the muscle second comes after every one that works it first.
  const rank = (e: Exercise) =>
    (e.primaryMuscles[0] === muscle ? 0 : 100) +
    (e.liftType === plan.liftType ? 0 : 10) +
    (e.id.endsWith(`-${plan.exerciseId}`) ? 0 : 1);
  const fits = STAND_INS.flatMap((id) => library.find((e) => e.id === id && !e.custom) ?? []).filter(
    (e) =>
      kit.includes(e.equipment) &&
      e.primaryMuscles.includes(muscle) &&
      (plan.liftType !== 'isolation' || e.liftType === 'isolation') &&
      !taken.has(e.id) &&
      !hurts(e),
  );
  return fits.sort((a, b) => rank(a) - rank(b) || kit.indexOf(a.equipment) - kit.indexOf(b.equipment))[0] ?? null;
}

/** The lifts as they can be done there, with their sets. One that nothing can stand in for is left out. */
export function forTrip(lifts: readonly ExercisePlan[], swap: Swap): ExercisePlan[] {
  const taken = new Set(lifts.map((l) => l.exerciseId));
  return lifts.flatMap((l) => {
    if (canDo(l, swap.kit)) return [l];
    const other = standIn(l, swap, taken);
    if (!other) return [];
    taken.add(other.id);
    return [{ ...planFor(other, l.key, l.sets), superset: l.superset }];
  });
}
