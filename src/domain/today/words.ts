import { isPaused } from './facts';
import { doing, isDue, sessionsToday, todaysSession, type TodaysSession } from './session';
import type { TodayInput } from './types';

const lighterWord = (sportId: string) => (sportId === 'lift' ? 'Lighter' : 'Easier');

/**
 * The words beside the score. '' when there is nothing to call: training is paused, or there is no plan at all. `plannedId`
 * is the session that `pickCard` holds, so that the words and the card are about the same one.
 */
export function theCall(day: TodayInput, plannedId?: string): string {
  if (isPaused(day)) return '';
  if (day.openSession) return 'Under way.';
  const today = todaysSession(day, plannedId);
  if (today === null || !isDue(today)) {
    if (sessionsToday(day).some((p) => p.status === 'done')) return 'Training done.';
    return day.planned.length === 0 ? '' : 'Rest day.';
  }
  if (today.selected === 'mobility') return 'Rest day.';
  const { sportId } = doing(day, today.session);
  if (today.selected === 'lighter') return `${lighterWord(sportId)} today.`;
  // Also when the score is fine and something hurts or the person feels rough: never a reason to push.
  if (today.offered) return `${lighterWord(sportId)} is an option.`;
  if (day.band === 'push') return 'Push today.';
  return sportId === 'run' ? 'Run as planned.' : 'Train as planned.';
}

/** A row that never moves. */
export interface TodayRow {
  /** The id of the sport, or 'training', 'food', 'water' or 'plan'. */
  readonly id: string;
  readonly title: string;
  /** Today's session of that sport and how it stands, or Paused. Null when there is none, and for the other rows. */
  readonly line: string | null;
  /** That session, for the tap that takes a skip back. */
  readonly plannedId: string | null;
}

function lineOf(day: TodayInput, t: TodaysSession): string {
  if (t.skipped) return 'Skipped';
  const { title, sportId } = doing(day, t.session);
  if (t.session.status === 'done') return `${title}, done`;
  if (t.selected === 'mobility') return 'Mobility';
  return t.selected === 'lighter' ? `${title}, ${lighterWord(sportId).toLowerCase()}` : title;
}

/** The first two sports, food and the plan. With one sport or none: training, food, water and the plan. */
export function alwaysHere(day: TodayInput): TodayRow[] {
  const today = sessionsToday(day);
  const row = (id: string, title: string): TodayRow => ({ id, title, line: null, plannedId: null });
  const training = (id: string, title: string, plannedId?: string): TodayRow => {
    const t = plannedId === undefined ? null : todaysSession(day, plannedId);
    return { id, title, line: isPaused(day) ? 'Paused' : t && lineOf(day, t), plannedId: plannedId ?? null };
  };
  const food = row('food', 'Food');
  const plan = row('plan', 'Plan');
  if (day.sports.length < 2) return [training('training', 'Training', today[0]?.id), food, row('water', 'Water'), plan];
  const sports = day.sports.slice(0, 2).map((s) => training(s.id, s.name, today.find((p) => p.sportId === s.id)?.id));
  return [...sports, food, plan];
}
