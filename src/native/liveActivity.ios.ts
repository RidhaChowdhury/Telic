import { addUserInteractionListener } from 'expo-widgets';

import type { WorkoutActivity } from '@/domain/lifting/activity';

import type { ActivityAction } from './liveActivity';
import WorkoutLiveActivity, { WORKOUT_ACTIVITY_NAME } from './WorkoutActivity';

export type { ActivityAction, WorkoutActivity };

// expo-widgets cannot ask iOS whether Live Activities are allowed; only starting one finds out.
let refused = false;

export const liveActivitiesEnabled = (): boolean => !refused;

// Calls run one after another, so two quick updates can never both see "none running" and start two activities.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = (job: () => Promise<void>): Promise<void> => {
  const run = queue.then(job).catch(() => {});
  queue = run;
  return run;
};

export function showWorkoutActivity(activity: WorkoutActivity): Promise<void> {
  return inOrder(async () => {
    // The rest end is the stale date: at zero iOS marks the activity stale by itself and the layout says "Rest over".
    const staleDate = activity.restEndsAt === null ? undefined : new Date(activity.restEndsAt);
    // One left over from a killed app is adopted, never doubled.
    const [running, ...extra] = WorkoutLiveActivity.getInstances();
    if (!running) {
      try {
        WorkoutLiveActivity.start(activity, undefined, staleDate);
        refused = false;
      } catch (e) {
        // Other failures (such as starting while in the background) say nothing about the setting.
        refused = /not supported/i.test(String((e as Error)?.message));
      }
      return;
    }
    refused = false;
    await running.update(activity, staleDate);
    await Promise.all(extra.map((e) => e.end('immediate').catch(() => {})));
  });
}

export function endWorkoutActivity(): Promise<void> {
  return inOrder(async () => {
    await Promise.all(WorkoutLiveActivity.getInstances().map((a) => a.end('immediate').catch(() => {})));
  });
}

const ACTIONS: readonly ActivityAction[] = ['minus15', 'plus15', 'skip'];

export function onActivityAction(listener: (action: ActivityAction) => void): () => void {
  try {
    const subscription = addUserInteractionListener((event) => {
      const action = ACTIONS.find((a) => a === event.target);
      if (event.source === WORKOUT_ACTIVITY_NAME && action) listener(action);
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}
