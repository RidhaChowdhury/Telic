import type { HealthLink } from '@/domain/log';

export interface WorkoutToSave {
  /** Session id, stored with the workout so Telic recognises its own on read-back. */
  readonly id: string;
  readonly start: Date;
  readonly end: Date;
  /** Estimated energy, or null when body weight is unknown. */
  readonly kcal: number | null;
  /** Which sport, by its id in the sports table. Lifting when it is left out. */
  readonly sportId?: string;
  readonly distanceKm?: number | null;
}

/**
 * Makes Apple Health hold this workout once, as it is now, or links to the one a Watch already recorded. Asks for
 * permission the first time. Never throws. This is the version for web and tests; healthWorkout.ios.ts is the real one.
 */
export async function saveWorkoutToHealth(w: WorkoutToSave): Promise<HealthLink> {
  // Not 'failed': that would be tried again and again.
  return { status: 'declined', workoutId: null, kcal: w.kcal };
}

/**
 * Whether Telic's own copy of this session is there. Null: nobody knows, because saving is off or Health cannot be read now.
 * Never throws.
 */
export async function isWorkoutInHealth(_id: string): Promise<boolean | null> {
  return false;
}

/** Takes out what Telic saved of a session that is gone. False: it could not be done now. Never throws. */
export async function removeWorkoutFromHealth(_id: string): Promise<boolean> {
  return true;
}
