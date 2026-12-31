import type { BodyOf } from '@/contracts/records';
import { DEFAULT_COACH, type CoachPrefs } from '@/contracts/entities/coach';
import type { SettingKey } from '@/contracts/settings';
import * as rules from '@/domain/coachNotices';
import { startOfDay } from '@/domain/dates';
import * as notifications from '@/domain/notifications';

/**
 * One invented person's day, and what the coach has to say on it. Two functions, one after the other:
 *
 *   coachNotices(input)  ->  what still wants to go out: the coach's own, written for the Lock Screen, and the `others`.
 *                            From `@/domain/coachNotices`, the subject of these tests
 *   planNotices(input)   ->  what really goes out on `input.day`, with the cap and the quiet hours of the whole app.
 *                            From `@/domain/notifications`, tested in tests/acceptance/notifications
 *
 * Every test here looks at what comes out at the end, so it does not matter which of the two holds something back.
 */
export interface Reason {
  /** The notification keeps this id. */
  readonly id: string;
  /** The same names as the switches under When it reaches out: `reach` in the contract CoachPrefs. */
  readonly why: 'morning' | 'session' | 'weekly' | 'offTrack' | 'food';
  readonly at: string;
  /** The last moment at which it still helps, or null when it always does. */
  readonly until: string | null;
  /** The name of the planned session, for `why: 'session'`. */
  readonly session: string | null;
  /** What the coach says in the chat. The notification opens it, so this may hold numbers and the Lock Screen may not. */
  readonly message: string;
}
/** What wants to go out. morning, session and coach are the coach's. The others are as in Settings, Notifications. */
export interface Want {
  readonly id: string;
  readonly kind: 'morning' | 'session' | 'coach' | 'reminder' | 'winddown' | 'weigh' | 'water' | 'food' | 'backup';
  readonly at: string;
  readonly until: string | null;
  readonly title: string;
  readonly body: string;
}
/** A row of the phone's table `notices` (docs/SCHEMA.md). `day` is the day it was for, on the clock of the phone back then. */
export interface Row {
  readonly id: string;
  readonly day: string;
  readonly kind: string;
  readonly at: string;
  readonly state: 'planned' | 'sent' | 'held' | 'dropped';
}
type Situation = BodyOf<'situation'>;
export interface Input {
  /** The day that is planned, in local time. */
  readonly day: string;
  /** The time of planning. */
  readonly now: Date;
  readonly reasons: readonly Reason[];
  /** What Telic wants to send that is not from the coach. */
  readonly others: readonly Want[];
  readonly earlier: readonly Row[];
  readonly situations: readonly Situation[];
  /** When a crisis card last showed, or null. */
  readonly crisisAt: string | null;
  readonly prefs: CoachPrefs;
  /** Only the settings that were changed. */
  readonly settings: Readonly<Partial<Record<SettingKey, boolean | string | number>>>;
}

// Both are typed here and not by the app, so these tests are checked in full before either function is written.
const { coachNotices } = rules as { coachNotices: (input: Input) => readonly Want[] };
const { planNotices } = notifications as unknown as {
  planNotices: (input: Omit<Input, 'reasons' | 'others' | 'crisisAt' | 'prefs'> & { wants: readonly Want[] }) => readonly Want[];
};

export const TUESDAY = '2026-12-15';
export const WEDNESDAY = '2026-12-16';
export const THURSDAY = '2026-12-17';

/** The time on the clock of the phone, as it is stored. */
export const at = (clock: string, day = WEDNESDAY): string => {
  const [h, m] = clock.split(':').map(Number);
  const d = startOfDay(day);
  d.setHours(h!, m, 0, 0);
  return d.toISOString();
};
/** So many hours after a moment, whatever the clocks do. */
export const hoursAfter = (instant: string, hours: number) => new Date(Date.parse(instant) + hours * 3_600_000).toISOString();

/** What the coach says in the chat. Every number and every finding in here is made up. */
export const SAYS: Readonly<Record<Reason['why'], string>> = {
  morning: 'Recovery 38. HRV 41 ms, resting pulse 63, and you slept 5h 12m. The session stays, and a lighter one is ready.',
  session: 'Upper is on for 52 minutes. Your left shoulder hurt last week, and recovery is 38, so stop at an effort of 7.',
  weekly: 'Your trend went from 82.9 to 82.4 kg, and you ate 2,140 kcal a day. I would move food to 2,040.',
  offTrack: 'Your HRV is under your usual for the 4th day, at 41 ms, and your resting pulse is up by 9.',
  food: 'You have 850 kcal and 62 g of protein left today.',
};
export const WHYS = Object.keys(SAYS) as Reason['why'][];

export const reason = (why: Reason['why'], clock: string, over: Partial<Reason> & { on?: string } = {}): Reason => {
  const { on = WEDNESDAY, ...rest } = over;
  const session = why === 'session' ? 'Upper' : null;
  return { id: `${why}-${on}`, why, at: at(clock, on), until: null, session, message: SAYS[why], ...rest };
};
export const MORNING = reason('morning', '07:30');
export const WEEKLY = reason('weekly', '08:00');
export const OFF_TRACK = reason('offTrack', '12:00');
export const SESSION = reason('session', '17:15');
export const FOOD = reason('food', '19:00');
export const ALL = [MORNING, WEEKLY, OFF_TRACK, SESSION, FOOD];

/** Something that Telic sends and the coach does not. */
export const other = (kind: Want['kind'], clock: string): Want => ({
  id: `telic-${kind}`,
  kind,
  at: at(clock),
  until: null,
  title: `About ${kind}`,
  body: 'Made up.',
});

/** The coach is switched on, and may send up to 3 a day about everything, unless a test says otherwise. */
export const reach = (over: Partial<CoachPrefs['reach']> = {}, more: Partial<CoachPrefs> = {}): CoachPrefs => ({
  ...DEFAULT_COACH,
  enabled: true,
  ...more,
  reach: { enabled: true, maxPerDay: 3, morning: true, session: true, weekly: true, offTrack: true, food: true, ...over },
});
export const atMost = (maxPerDay: number) => ({ prefs: reach({ maxPerDay }) });

/** The app's own cap is at its highest, and its reminders are on, so that nothing but the rule under test decides. */
const OPEN = { 'notif.cap': '3', 'notif.weigh': true, 'notif.water': true, 'notif.food': true } as const;

/** What goes out on a Wednesday that is planned at 6 in the morning. Quiet hours are 22:00 to 07:00. */
export function goesOut(reasons: readonly Reason[], over: Partial<Input> = {}): readonly Want[] {
  const input: Input = {
    day: WEDNESDAY,
    now: new Date(at('06:00', over.day)),
    reasons,
    others: [],
    earlier: [],
    situations: [],
    crisisAt: null,
    prefs: reach(),
    ...over,
    settings: { ...OPEN, ...over.settings },
  };
  const { day, now, earlier, situations, settings } = input;
  return planNotices({ day, now, earlier, situations, settings, wants: coachNotices(input) });
}
export const idsOf = (sent: readonly Want[]) => sent.map((n) => n.id);
/** Which go out, and when. */
export const timesOf = (sent: readonly Want[]) => sent.map((n) => [n.id, n.at]);

const KIND: Partial<Record<Reason['why'], Want['kind']>> = { morning: 'morning', session: 'session' };
/** The row in the phone's table of something the coach had to say. */
export const row = (r: Reason, state: Row['state'] = 'sent', day = WEDNESDAY): Row => ({
  id: r.id,
  day,
  kind: KIND[r.why] ?? 'coach',
  at: r.at,
  state,
});

export const situation = (over: Partial<Situation> = {}): Situation => ({
  id: 'situation-1',
  kind: 'sick',
  from: TUESDAY,
  until: null,
  detail: [],
  minutes: null,
  ...over,
});
