import { clockMin } from './clock';
import { askIfHurting, checkInDue, isOn, isPaused, pinnedScreen, weekday } from './facts';
import { askedFor, cardOfScreen, learned, type HabitCard } from './habit';
import { AWAY_MIN, DAY_STARTS_HOUR, MORNING_ENDS_MIN, OPENED_FROM_SEC } from './limits';
import { isDue, isNearUsualTime, todaysSession } from './session';
import type { TodayInput } from './types';

/**
 * The one card of Today that changes with the moment (docs/specs/today.md, section 3): the first rule that has a card to show
 * decides. A card that is done or switched off gives way to the next rule, never to the runner-up.
 *
 *   resume    a session that is going on      food   the food that is usual at this hour
 *   paused    sick                            day    the food of the day so far
 *   hurting   does it still hurt?             plan   what comes next in the plan
 *   checkin   the weekly check-in             session, recovery
 */
const CARDS = ['resume', 'paused', 'hurting', 'checkin', 'recovery', 'session', 'food', 'day', 'plan'] as const;
export type Card = (typeof CARDS)[number];

export interface CardPick {
  readonly card: Card;
  /** The small line that says why it is there. */
  readonly reason: string;
  /** Ask "Show this whenever you're here?" under it. The answer goes with this place and this card. */
  readonly ask: { readonly placeId: string; readonly card: HabitCard } | null;
  /**
   * The session Today is about, for the card, the words beside the score and every tap. It is held as long as the card is:
   * with two in a day the clock alone would change them. Null: there is none.
   */
  readonly plannedId: string | null;
  /** Training was paused already. One that starts later takes the place of any card. */
  readonly paused: boolean;
}
type Choice = Pick<CardPick, 'card' | 'reason' | 'ask'>;

/** The card on the screen. `awaySince`: when the app left the screen, null for as long as it is looked at. */
export type Shown = Partial<Omit<CardPick, 'card'>> & { readonly card: string; readonly awaySince: string | null };

const isCard = (x: string): x is Card => (CARDS as readonly string[]).includes(x);

/** The card there is for what was asked, or null when it is done, switched off or has nothing in it. */
function toShow(day: TodayInput, card: Card, plannedId?: string): Card | null {
  const only = (there: boolean) => (there ? card : null);
  switch (card) {
    case 'resume':
      return only(day.openSession !== null);
    case 'paused':
      return only(isPaused(day));
    case 'hurting':
      return only(askIfHurting(day));
    case 'checkin':
      return only(checkInDue(day));
    case 'recovery':
      return only(day.healthConnected && isOn(day, 'today.card.recovery'));
    case 'session':
      return only(isDue(todaysSession(day, plannedId)) && !isPaused(day));
    case 'food':
      if (!isOn(day, 'today.card.food')) return null;
      return day.usualFood ? only(!day.usualFood.logged) : 'day';
    case 'day':
      return only(isOn(day, 'today.card.food'));
    case 'plan':
      return 'plan';
  }
}

/** Why a card is there when nothing was learned about it. */
function reasonOf(day: TodayInput, card: Card): string {
  switch (card) {
    case 'resume':
      return `${day.openSession?.title ?? 'Session'}, in progress`;
    case 'paused':
      return 'Sick';
    case 'hurting':
      return 'A week on';
    case 'checkin':
      return weekday(day);
    case 'recovery':
      return 'This morning';
    case 'session':
    case 'plan':
      return 'Next in your plan';
    case 'food':
    case 'day':
      return 'Your day so far';
  }
}

/** What the plan and the clock show. */
function byTheClock(day: TodayInput): Card {
  const now = clockMin(day.now);
  const inTheMorning = now >= DAY_STARTS_HOUR * 60 && now < MORNING_ENDS_MIN;
  const morning = inTheMorning && toShow(day, day.healthConnected ? 'recovery' : 'day');
  if (morning) return morning;
  const today = todaysSession(day);
  const session = toShow(day, 'session');
  if (session && today && isNearUsualTime(day, today.session.sportId)) return session;
  return toShow(day, 'day') ?? session ?? 'plan';
}

/** The card that a notification or a widget named, just now. */
function fromOutside(day: TodayInput): Card | null {
  if (!day.openedFrom) return null;
  const agoMs = day.now.getTime() - Date.parse(day.openedFrom.at);
  if (!(agoMs >= 0 && agoMs <= OPENED_FROM_SEC * 1000)) return null;
  const { card } = day.openedFrom;
  return isCard(card) ? toShow(day, card) : null;
}

function choose(day: TodayInput): Choice {
  const plain = (card: Card): Choice => ({ card, reason: reasonOf(day, card), ask: null });
  if (day.openSession) return plain('resume');

  const named = fromOutside(day);
  if (named) return plain(named);

  const rule = (['paused', 'hurting', 'checkin'] as const).find((c) => toShow(day, c));
  if (rule) return plain(rule);

  const first = cardOfScreen(pinnedScreen(day));
  const pinned = first && toShow(day, first);
  if (pinned) return { card: pinned, reason: 'Your pick', ask: null };

  const asked = askedFor(day);
  const kept = asked && isCard(asked.card) ? toShow(day, asked.card) : null;
  if (asked && kept) return { card: kept, reason: asked.reason, ask: null };

  const clock = byTheClock(day);
  for (const { card: habit, reason, placeId } of learned(day)) {
    const card = toShow(day, habit);
    if (!card) continue;
    // Once for each place and card: a row means that it was asked.
    const known = day.placeCards.some((c) => c.placeId === placeId && c.card === habit);
    return { card, reason, ask: placeId !== null && card !== clock && !known ? { placeId, card: habit } : null };
  }
  return plain(clock);
}

export const pickCard = (day: TodayInput): CardPick => ({
  ...choose(day),
  plannedId: todaysSession(day)?.session.id ?? null,
  paused: isPaused(day),
});

/**
 * The card for a Today that is open already, or comes back. While somebody looks at it nothing moves, unless they did
 * something: started, finished or skipped a session, paused training, or logged what is on the card. Null for `shown`: Today
 * was just opened.
 */
export function cardToShow(shown: Shown | null, day: TodayInput): CardPick {
  if (shown === null || day.openSession) return pickCard(day);
  const paused = isPaused(day);
  // Newer than the notification that Today was opened from, so that does not count any more.
  if (paused && !shown.paused) return pickCard({ ...day, openedFrom: null });
  const { card } = shown;
  const named = fromOutside(day);
  if (named && named !== card) return pickCard(day);
  const awayMs = shown.awaySince === null ? 0 : day.now.getTime() - Date.parse(shown.awaySince);
  const held = shown.plannedId ?? undefined;
  if (awayMs >= AWAY_MIN * 60_000 || !isCard(card) || toShow(day, card, held) !== card) return pickCard(day);
  const about = todaysSession(day, held);
  return {
    card,
    reason: shown.reason ?? reasonOf(day, card),
    ask: shown.ask ?? null,
    plannedId: (isDue(about) ? about : todaysSession(day))?.session.id ?? null,
    paused,
  };
}
