import { addDays } from '../dates';
import { apart, clockMin, todayKey } from './clock';
import { dayKindOf, isOn } from './facts';
import { AROUND_NOW_MIN, HABIT, OPENS_AFTER_NO, VISITS_IGNORED } from './limits';
import type { Open, PlaceCard, TodayInput } from './types';

/** The cards a person can choose or teach. */
export type HabitCard = 'recovery' | 'session' | 'food' | 'plan';

const CARD_OF = new Map<string, HabitCard>([
  ['recovery', 'recovery'],
  ['training', 'session'],
  ['food', 'food'],
  ['plan', 'plan'],
]);
/** The card of a screen, as `opens` and the setting `today.first` name it. */
export const cardOfScreen = (screen: string): HabitCard | null => CARD_OF.get(screen) ?? null;

export interface Learned {
  readonly card: HabitCard;
  readonly reason: string;
  /** Learned at the place where the person is now. */
  readonly placeId: string | null;
}

/** The screen that was opened first most of the time, or null when it is not a habit. */
function winner(day: TodayInput, matches: (o: Open) => boolean): string | null {
  const from = addDays(todayKey(day.now), -HABIT.days);
  const opens = day.opens
    .filter((o) => o.first && matches(o))
    .map((o) => ({ ...o, day: todayKey(new Date(o.at)) }))
    .filter((o) => o.day >= from)
    .sort((a, b) => b.at.localeCompare(a.at) || a.screen.localeCompare(b.screen))
    .slice(0, HABIT.newest);
  if (opens.length < HABIT.opens || new Set(opens.map((o) => o.day)).size < HABIT.onDays) return null;
  const count = (screen: string) => opens.filter((o) => o.screen === screen).length;
  // Over half, so there is never a tie.
  return opens.find((o) => count(o.screen) >= HABIT.share * opens.length)?.screen ?? null;
}

const opensSince = (day: TodayInput, row: PlaceCard, there: (o: Open) => boolean) =>
  day.opens.filter((o) => o.at > row.at && cardOfScreen(o.screen) === row.card && there(o)).length;

/** Where the person is, as far as Today may use it. */
export const placeOf = (day: TodayInput) => (isOn(day, 'today.learn') && isOn(day, 'today.place') ? day.place : null);

/** What was learned for this moment, the closest match first. */
export function learned(day: TodayInput): Learned[] {
  if (!isOn(day, 'today.learn')) return [];
  const place = placeOf(day);
  const here = (o: Open) => o.placeId === place?.id;
  const rows = day.placeCards.filter((c) => c.placeId === (place?.id ?? ''));
  if (place && rows.some((c) => c.answer === 'no' && opensSince(day, c, here) < OPENS_AFTER_NO)) return [];

  const now = clockMin(day.now);
  const kind = dayKindOf(day);
  const aroundNow = (o: Open) => apart(o.minute, now) <= AROUND_NOW_MIN && o.dayKind === kind;
  const found: [string | null, string, string | null][] = [];
  if (place) {
    found.push([winner(day, (o) => here(o) && aroundNow(o)), `At ${place.name}, around now`, place.id]);
    if (place.kind !== 'home') found.push([winner(day, here), `At ${place.name}`, place.id]);
  }
  found.push([winner(day, aroundNow), 'Usually around now', null]);

  const passedOver = (card: HabitCard) =>
    rows.some((c) => c.card === card && c.ignored >= VISITS_IGNORED && opensSince(day, c, () => true) === 0);
  return found.flatMap(([screen, reason, placeId]) => {
    const card = screen === null ? null : cardOfScreen(screen);
    return card === null || passedOver(card) ? [] : [{ card, reason, placeId }];
  });
}

/** The card this person asked for at this place, the newest answer first. */
export function askedFor(day: TodayInput): { card: string; reason: string } | null {
  const place = placeOf(day);
  if (!place) return null;
  const yes = day.placeCards.filter((c) => c.placeId === place.id && c.answer === 'yes');
  const newest = [...yes].sort((a, b) => b.at.localeCompare(a.at) || a.card.localeCompare(b.card))[0];
  return newest ? { card: newest.card, reason: `At ${place.name}, your pick` } : null;
}
