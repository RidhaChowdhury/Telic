/**
 * The workout on the Lock Screen and in the Dynamic Island. This file is the
 * version for web and tests, where there is nothing to show;
 * liveActivity.ios.ts is the real one. Screens call it without checking.
 */
export interface WorkoutActivity {
  /** "Upper" */
  readonly title: string;
  /** "Bench press" */
  readonly exercise: string;
  /** "Set 3 of 4", "Warm-up 1 of 3" */
  readonly setLabel: string;
  /** "225 x 8" with a real multiplication sign, or "" when not known yet. */
  readonly target: string;
  /** Epoch ms. Both null when not resting. */
  readonly restStartedAt: number | null;
  readonly restEndsAt: number | null;
}

export type ActivityAction = 'minus15' | 'plus15' | 'skip';

/** False when the user turned Live Activities off for Telic in iOS Settings, or on web. */
export const liveActivitiesEnabled = (): boolean => false;

/** Shows or updates the workout. Starting needs the app in the foreground, so call it when a workout opens. */
export async function showWorkoutActivity(_activity: WorkoutActivity): Promise<void> {}

/** Clears every Telic activity, including one left over from an app that was killed. */
export async function endWorkoutActivity(): Promise<void> {}

/** Taps on -15, +15 and Skip on the Lock Screen. Returns an unsubscribe function. */
export function onActivityAction(_listener: (action: ActivityAction) => void): () => void {
  return () => {};
}
