import type { WeightUnit, WorkoutSession } from '../log';
import { formatGoal, setLabel } from './format';
import { currentSet } from './rest';

/** What the Lock Screen and Dynamic Island show. Plain data, so it can cross into the widget. */
export interface WorkoutActivity {
  /** "Upper" */
  readonly title: string;
  /** "Bench press" */
  readonly exercise: string;
  /** "Set 3 of 4", "Warm-up 1 of 3", "All sets done" */
  readonly setLabel: string;
  /** "225 × 8", or "" when not known yet. */
  readonly target: string;
  /** Epoch ms. Both null when not resting. */
  readonly restStartedAt: number | null;
  readonly restEndsAt: number | null;
}

/** The next set to do, and the rest running before it. */
export function activityFor(session: WorkoutSession, unit: WeightUnit): WorkoutActivity {
  const rest = session.rest ?? null;
  const base = {
    title: session.title,
    restStartedAt: rest ? Date.parse(rest.startedAt) : null,
    restEndsAt: rest ? Date.parse(rest.endsAt) : null,
  };
  const at = currentSet(session);
  const exercise = at ? session.exercises[at.exercise] : undefined;
  if (!at || !exercise) {
    // Every set is done: name the exercise worked last.
    const last = session.exercises[session.lastSet?.exercise ?? session.exercises.length - 1];
    return { ...base, exercise: last?.name ?? '', setLabel: 'All sets done', target: '' };
  }
  const set = exercise.sets[at.set];
  return { ...base, exercise: exercise.name, setLabel: setLabel(exercise, at.set), target: set ? formatGoal(set, unit) : '' };
}
