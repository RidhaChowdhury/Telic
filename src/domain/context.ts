import { median } from './baseline';
import type { RecoveryCheck, WorkoutSession } from './log';
import type { DailyPlan } from './plan';
import type { DayMetrics } from './types';

/**
 * Which card sits under the Daily Call right now (docs/PRD.md 4.1).
 * Order matters: an open workout always wins, then an explicit focus from a
 * notification tap, then gym arrival, then time of day.
 */
export type SecondCard = 'resume-workout' | 'workout' | 'recovery' | 'food';

/** Notification deep links set this. */
export type Focus = 'recovery' | 'workout' | null;

const MORNING_END_MIN = 11 * 60;
const BEFORE_WORKOUT_MIN = 90;
const AFTER_WORKOUT_MIN = 60;

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/**
 * Usual workout start, minutes after midnight: the setting if given, else the
 * median start of training in the last 21 days (needs 3 sessions), else null.
 */
export function usualWorkoutMin(
  setting: string | null,
  history: readonly DayMetrics[],
  sessions: readonly WorkoutSession[],
): number | null {
  if (setting) return toMin(setting);
  const recent = history.slice(-21);
  const fromDays = new Set(recent.map((d) => d.day));
  const starts = [
    ...recent.flatMap((d) => d.workouts.map((w) => w.start.getHours() * 60 + w.start.getMinutes())),
    ...sessions
      .filter((s) => fromDays.has(s.day))
      .map((s) => {
        const d = new Date(s.startedAt);
        return d.getHours() * 60 + d.getMinutes();
      }),
  ];
  return starts.length >= 3 ? Math.round(median(starts)) : null;
}

export function secondCard(args: {
  now: Date;
  focus: Focus;
  atGym: boolean;
  openSession: WorkoutSession | null;
  trainedToday: boolean;
  /** Not read: a low day is a training day like any other. Today's hook still passes it, until S4-04 replaces both. */
  plan: DailyPlan;
  recovery: RecoveryCheck | null;
  workoutMin: number | null;
}): SecondCard {
  const { now, focus, atGym, openSession, trainedToday, recovery, workoutMin } = args;
  if (openSession) return 'resume-workout';
  if (focus === 'workout') return 'workout';
  if (focus === 'recovery') return 'recovery';
  if (atGym && !trainedToday) return 'workout';
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (workoutMin !== null && !trainedToday) {
    if (nowMin >= workoutMin - BEFORE_WORKOUT_MIN && nowMin <= workoutMin + AFTER_WORKOUT_MIN) return 'workout';
  }
  if (nowMin < MORNING_END_MIN && !recovery?.viewedAt) return 'recovery';
  return 'food';
}
