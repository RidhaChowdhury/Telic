/**
 * Coach notification policy (docs/PRD.md 4.7). Pure: the app asks this what
 * to schedule, then hands the result to the OS. Hard cap 3 a day, default 2.
 */
export const MAX_PER_DAY = 3;
export const DEFAULT_PER_DAY = 2;

export type NotificationKind = 'morning' | 'workout' | 'evening';

export interface PlannedNotification {
  readonly kind: NotificationKind;
  /** Minutes after local midnight. */
  readonly atMin: number;
  readonly title: string;
  readonly body: string;
  /** Deep link the tap opens. */
  readonly url: string;
}

export const clampPerDay = (n: number) => Math.max(0, Math.min(MAX_PER_DAY, Math.round(n)));

/**
 * Priority order when the user allows fewer than three: morning card first,
 * then the workout nudge, then the evening wind-down. Gym arrival replaces
 * the timed workout nudge rather than adding to it, so it never pushes the
 * count past the cap.
 */
export function planNotifications(args: {
  perDay: number;
  wakeMin: number | null;
  workoutMin: number | null;
  restDay: boolean;
  gymGeofence: boolean;
  bedtimeMin: number | null;
  sessionTitle: string;
}): PlannedNotification[] {
  const cap = clampPerDay(args.perDay);
  const out: PlannedNotification[] = [];
  out.push({
    kind: 'morning',
    atMin: (args.wakeMin ?? 7 * 60) + 15,
    title: 'Your call for today',
    body: 'Recovery is in. Ten seconds to see today’s plan.',
    url: 'telic://?focus=recovery',
  });
  if (!args.restDay && args.workoutMin !== null && !args.gymGeofence) {
    out.push({
      kind: 'workout',
      atMin: Math.max(0, args.workoutMin - 30),
      title: args.sessionTitle,
      body: 'Tap to open today’s workout.',
      url: 'telic://?focus=workout',
    });
  }
  if (args.bedtimeMin !== null) {
    out.push({
      kind: 'evening',
      atMin: Math.max(0, args.bedtimeMin - 45),
      title: 'Wind down',
      body: 'Lights out soon keeps tomorrow’s recovery on track.',
      url: 'telic://',
    });
  }
  // With a gym geofence, one slot is held for the arrival nudge.
  const timedCap = args.gymGeofence && !args.restDay ? Math.max(0, cap - 1) : cap;
  return out.slice(0, timedCap);
}
