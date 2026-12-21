/**
 * The workout on the Lock Screen and in the Dynamic Island. This file is the
 * version for web and tests, where there is nothing to show;
 * liveActivity.ios.ts is the real one. Screens call it without checking.
 */
import type { WorkoutActivity } from '@/domain/lifting/activity';

export type { WorkoutActivity };

export type ActivityAction = 'minus15' | 'plus15' | 'skip';

/** False on web, or once iOS has refused to start one because Live Activities are off for Telic in iOS Settings. Starting is the only way to find out, so it stays true until then. */
export const liveActivitiesEnabled = (): boolean => false;

/** Shows or updates the workout. Starting needs the app in the foreground, so call it when a workout opens. */
export async function showWorkoutActivity(_activity: WorkoutActivity): Promise<void> {}

/** Clears every Telic activity, including one left over from an app that was killed. */
export async function endWorkoutActivity(): Promise<void> {}

/** Taps on -15, +15 and Skip on the Lock Screen. Returns an unsubscribe function. */
export function onActivityAction(_listener: (action: ActivityAction) => void): () => void {
  return () => {};
}
