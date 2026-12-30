import type { BodyOf } from '@/contracts/records';
import { planNotices } from '@/domain/notifications';
import { startOfDay } from '@/domain/dates';

/**
 * One invented person's day, and what wants to send them a notification. From `@/domain/notifications`:
 *
 *   planNotices(input)  ->  what goes out on `input.day`, in the order of time. Each is the want as it was given, with `at`
 *                           as the time it really goes out. What is not in the list is not sent, on that day or later.
 *
 *   day         the day that is planned, in local time. It may be tomorrow, because iOS has to know in advance
 *   now         the time of planning
 *   wants       what wants to go out, in any order: { id, kind, at, until, title, body }
 *                 at     when it wants to go out
 *                 until  the last moment at which it still helps, or null when it always does
 *                 kind   morning    the coach's morning call          session  before a planned session, of any sport
 *                        coach      anything else from the coach      reminder one the person asked for
 *                        winddown, weigh, water, food, backup         as in Settings, under "What can send them"
 *   earlier     rows of the phone's own table `notices` (docs/SCHEMA.md). iOS sends while Telic is closed, so one that is
 *               still 'planned' and whose time has passed went out too
 *   situations  as in the contract. Sick without an end means that training is paused
 *   settings    only the settings that were changed, by their key in src/contracts/settings.ts
 *
 * The rest alert is not a want: the person started that timer. It never goes through this function.
 */
export type Input = Parameters<typeof planNotices>[0];
export type Want = Input['wants'][number];
type Earlier = Input['earlier'][number];
type Situation = BodyOf<'situation'>;

export const TUESDAY = '2026-12-15';
export const WEDNESDAY = '2026-12-16';
export const THURSDAY = '2026-12-17';

/** The local time on a day, as it is stored. */
export const at = (clock: string, day = WEDNESDAY): string => {
  const [h, m] = clock.split(':').map(Number);
  const d = startOfDay(day);
  d.setHours(h!, m, 0, 0);
  return d.toISOString();
};

export const want = (kind: Want['kind'], clock: string, over: Partial<Want> & { on?: string } = {}): Want => {
  const { on = WEDNESDAY, ...rest } = over;
  return { id: `${kind}-${on}`, kind, at: at(clock, on), until: null, title: `About ${kind}`, body: 'Made up.', ...rest };
};
export const MORNING = want('morning', '07:30');
export const SESSION = want('session', '17:15');
export const WINDDOWN = want('winddown', '21:30');
export const WEIGH = want('weigh', '07:10');
export const BACKUP = want('backup', '12:00');
export const WATER = want('water', '15:00');
export const FOOD = want('food', '19:00');

/** Reminders to weigh in, drink and log food start off. Here they are on, so that nothing but the rule under test decides. */
const ALL_ON = { 'notif.weigh': true, 'notif.water': true, 'notif.food': true };

/** Planned at 6 in the morning of a Wednesday, for that day, with nothing changed in Settings. */
export const planFresh = (wants: readonly Want[], over: Partial<Input> = {}) =>
  planNotices({ day: WEDNESDAY, now: new Date(at('06:00')), wants, earlier: [], situations: [], settings: {}, ...over });
/** The same with every reminder on. Quiet hours are still 22:00 to 07:00, and the cap is 2. */
export const plan = (wants: readonly Want[], { settings, ...over }: Partial<Input> = {}) =>
  planFresh(wants, { ...over, settings: { ...ALL_ON, ...settings } });
export const kinds = (sent: ReturnType<typeof plan>) => sent.map((n) => n.kind);
/** Which go out, and when. */
export const times = (sent: ReturnType<typeof plan>) => sent.map((n) => [n.kind, n.at]);

/** The row of a want in the phone's table. */
export const row = (w: Want, state: Earlier['state'], day = WEDNESDAY): Earlier => ({
  id: w.id,
  day,
  kind: w.kind,
  at: w.at,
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
/** Sick since yesterday, until the person says otherwise. */
export const SICK = situation();
