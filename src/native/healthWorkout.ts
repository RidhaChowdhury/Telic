import type { HealthLink } from '@/domain/log';

export interface WorkoutToSave {
  /** Session id, stored with the workout so Telic recognises its own on read-back. */
  readonly id: string;
  readonly start: Date;
  readonly end: Date;
  /** Estimated energy, or null when body weight is unknown. */
  readonly kcal: number | null;
}

/**
 * Writes one strength workout to Apple Health, or links to the one a Watch
 * already recorded. Asks for permission the first time. Never throws. This is
 * the version for web and tests; healthWorkout.ios.ts is the real one.
 */
export async function saveWorkoutToHealth(_w: WorkoutToSave): Promise<HealthLink> {
  return { status: 'failed', workoutId: null, kcal: _w.kcal };
}
