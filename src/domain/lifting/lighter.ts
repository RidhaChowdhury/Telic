import type { LiftSet, WorkoutSession } from '../log';
import { workSets, type Target, type TargetReason } from './progression';

/**
 * The lighter version of a lifting session: the same lifts and the same weights, one set less on each. It is for one day
 * only. It never raises a weight, and it never counts for or against the next one (`pastFor` leaves it out).
 */

/** Upper takes 52 minutes, and 40 with one set less on each lift. */
const SHARE_OF_MINUTES = 40 / 52;

/** One less, and never none. */
export const lighterSets = (sets: number): number => Math.max(1, sets - 1);

export const toFiveMinutes = (minutes: number): number => Math.round(minutes / 5) * 5;

export const lighterMinutes = (minutes: number): number =>
  Math.min(minutes, Math.max(5, toFiveMinutes(minutes * SHARE_OF_MINUTES)));

/** "Lighter Upper", on Today, in Lift and in the history. */
export const lighterName = (name: string): string => `Lighter ${name}`;

/** Whether this workout is the lighter version. While it is, nothing suggests more weight. */
export const isLighter = (session: Pick<WorkoutSession, 'program'>): boolean => session.program?.lighter === true;

/** Why a set has its target. `held`: a lighter day, so it is what was done last time. */
export type BuiltReason = TargetReason | 'held';

/** What was done last time, for so many sets. Null when no set was done. */
export function heldTargets(last: readonly LiftSet[], count: number): Target[] | null {
  const done = workSets(last).filter((s) => s.done && s.reps !== null);
  if (done.length === 0) return null;
  return Array.from({ length: count }, (_, i) => {
    const { weightKg, reps } = done[Math.min(i, done.length - 1)]!;
    return { weightKg, reps };
  });
}
