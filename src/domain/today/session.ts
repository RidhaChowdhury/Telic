import { lighterMinutes, lighterName, toFiveMinutes } from '../lifting/lighter';
import { apart, clockMin, todayKey } from './clock';
import { isPaused } from './facts';
import { AROUND_NOW_MIN, EASIER_LEAST_MIN, ROUGH, USUAL_TRAINING_MIN } from './limits';
import type { DayChoice, Offer, Planned, TodayInput } from './types';

/** Today's session, and what was picked for it. A low day changes neither: it only offers less. */
export interface TodaysSession {
  /** As it is in the plan. */
  readonly session: Planned;
  readonly selected: DayChoice['pick'];
  /** A saved workout that was picked in its place. */
  readonly routineId: string | null;
  readonly skipped: boolean;
  /** The lighter version of what is picked. It is there on every day, for the session sheet. */
  readonly lighter: Offer;
  /** Whether that version stands beside the session, one tap away. */
  readonly offered: boolean;
}

export const usualMinOf = (day: TodayInput, sportId: string): number => day.usualMin[sportId] ?? USUAL_TRAINING_MIN;
export const isNearUsualTime = (day: TodayInput, sportId: string): boolean =>
  apart(clockMin(day.now), usualMinOf(day, sportId)) <= AROUND_NOW_MIN;

const choiceFor = (day: TodayInput, p: Planned): DayChoice | null =>
  day.choices.filter((c) => c.day === p.day && c.plannedId === p.id).at(-1) ?? null;

/** The saved workout picked in place of this session. One that was deleted since does not count. */
function pickedRoutine(day: TodayInput, p: Planned): string | null {
  const id = choiceFor(day, p)?.routineId ?? null;
  return id !== null && day.saved?.every((w) => w.id !== id) ? null : id;
}

const isSkipped = (day: TodayInput, p: Planned): boolean => p.status === 'skipped' || (choiceFor(day, p)?.skipped ?? false);
const isOpen = (day: TodayInput, p: Planned): boolean => p.status === 'planned' && !isSkipped(day, p);

/** What will be done: the planned session, or the saved workout in its place. Saved workouts are lifting. */
export function doing(day: TodayInput, p: Planned): Planned {
  const id = pickedRoutine(day, p);
  if (id === null) return p;
  const saved = day.saved?.find((w) => w.id === id);
  const named = saved ? { title: saved.name, minutes: saved.minutes } : {};
  return { ...p, sportId: 'lift', routineId: id, style: null, distanceKm: null, offer: null, ...named };
}

/** Today's sessions: those still to do first, then the usual time nearest to now, then the person's order of sports. */
export function sessionsToday(day: TodayInput): Planned[] {
  const key = todayKey(day.now);
  const now = clockMin(day.now);
  const rank = (p: Planned) => {
    const at = day.sports.findIndex((s) => s.id === p.sportId);
    return [isOpen(day, p) ? 0 : 1, apart(now, usualMinOf(day, p.sportId)), at < 0 ? day.sports.length : at, p.order];
  };
  return day.planned
    .filter((p) => p.day === key)
    .map((p) => ({ p, rank: rank(p) }))
    .sort((a, b) => {
      const i = a.rank.findIndex((n, k) => n !== b.rank[k]);
      return i < 0 ? a.p.id.localeCompare(b.p.id) : a.rank[i]! - b.rank[i]!;
    })
    .map((x) => x.p);
}

/** Half the time and at least 20 minutes, never longer than the session itself. */
export const easierMinutes = (minutes: number): number =>
  Math.min(minutes, Math.max(EASIER_LEAST_MIN, toFiveMinutes(minutes / 2)));

/** "Easy ride" has no easier name, only a shorter one. */
const easierName = (title: string) =>
  /^easy\b/i.test(title) ? `Shorter ${title[0]!.toLowerCase()}${title.slice(1)}` : `Easier ${title}`;

/**
 * The lighter version of a lifting session, or the easier one of any other sport: the one the plan holds, else made here.
 * One set less leaves the effort of each set as it was. Half the time also leaves out the hard part.
 */
export function lighterVersion(p: Planned, reason: string): Offer {
  if (p.offer) return p.offer;
  const lifting = p.sportId === 'lift';
  const minutes = p.minutes === null ? null : lifting ? lighterMinutes(p.minutes) : easierMinutes(p.minutes);
  const share = p.minutes ? minutes! / p.minutes : 0.5;
  return {
    title: lifting ? lighterName(p.title) : easierName(p.title),
    style: p.style ?? null,
    minutes,
    effort: lifting ? p.effort : 'easy',
    ...(p.distanceKm ? { distanceKm: p.distanceKm * share } : {}),
    reason,
    from: 'recovery',
  };
}

const feelsRough = (day: TodayInput) => day.feel !== null && day.feel <= ROUGH;

function about(day: TodayInput, p: Planned): TodaysSession {
  const low = day.band === 'recover';
  const reason = low ? 'A low day' : feelsRough(day) ? 'You feel rough' : 'Less today';
  return {
    session: p,
    selected: choiceFor(day, p)?.pick ?? 'full',
    routineId: pickedRoutine(day, p),
    skipped: isSkipped(day, p),
    lighter: lighterVersion(doing(day, p), reason),
    offered: (low || feelsRough(day)) && isOpen(day, p) && !isPaused(day),
  };
}

/** The session Today is about, or null when none is planned. With `plannedId` that one, for the row of a skipped session. */
export function todaysSession(day: TodayInput, plannedId?: string): TodaysSession | null {
  const all = sessionsToday(day);
  const p = plannedId === undefined ? all[0] : all.find((x) => x.id === plannedId);
  return p ? about(day, p) : null;
}

export const isDue = (t: TodaysSession | null): boolean => t !== null && t.session.status === 'planned' && !t.skipped;

export type Change = Partial<Pick<DayChoice, 'pick' | 'routineId' | 'skipped'>> & {
  /** Another session than the one Today is about. */
  readonly plannedId?: string;
};

/**
 * The record of what the person tapped, on top of what was picked before. A skip keeps the pick, so taking it back brings
 * everything back. Any other pick ends the skip, and another workout starts in full. It is over at 04:00, or once a session
 * is started: whoever starts one stores `{ skipped: false }`.
 */
export function makeChoice(day: TodayInput, change: Change): DayChoice {
  const p = todaysSession(day, change.plannedId)?.session ?? null;
  const before = p && choiceFor(day, p);
  const another = change.routineId !== undefined;
  return {
    day: todayKey(day.now),
    sportId: p?.sportId ?? day.sports[0]?.id ?? 'custom:training',
    plannedId: p?.id ?? null,
    pick: change.pick ?? (another ? 'full' : (before?.pick ?? 'full')),
    routineId: another ? change.routineId! : (before?.routineId ?? null),
    skipped: change.skipped ?? false,
  };
}
