import type { z } from 'zod';

import type { PlaceKind } from '@/contracts/entities/places';
import type { WorkoutSession } from '@/contracts/entities/training';
import type { BodyOf } from '@/contracts/records';
import { addDays, startOfDay } from '@/domain/dates';
import type { Band } from '@/domain/types';

/**
 * One invented person's day, and what the rules of Today are told about it. Every function of `@/domain/today` below takes
 * this one object, and gives the same answer whenever it is given the same one:
 *
 *   pickCard(day)              -> { card, ... }: the one card that changes with the moment (docs/specs/today.md, section 3)
 *   cardToShow(shown, day)     -> the same, for a Today that is already open or comes back: it keeps the card or picks again
 *   todaysSession(day)         -> { session, selected, routineId, skipped, lighter, offered }, or null when none is planned
 *   makeChoice(day, change)    -> the DayChoice record of the contract, for what the person taps
 *   theCall(day)               -> the words beside the score (section 4)
 *   alwaysHere(day)            -> the rows that never move, each { id, title, ... } (section 8)
 *
 * In what todaysSession gives back:
 *   session    the planned session, exactly as it is in the plan
 *   selected   'full', 'lighter' or 'mobility'. 'full' until the person picks something else
 *   routineId  a saved workout that was picked in its place, or null
 *   lighter    the lighter or easier version, in the shape of `offer` in the contract's PlannedSession. It is there on every day,
 *              for the session sheet
 *   offered    whether that version stands beside the session on the card, one tap away
 */
export type Session = z.infer<typeof WorkoutSession>;
export type Planned = BodyOf<'planned'>;
export type Choice = BodyOf<'day_choice'>;
export type Sports = BodyOf<'sports'>['sports'];

/** A row of the phone's own table `opens` (docs/SCHEMA.md). `screen` is 'recovery', 'training', 'food' or 'plan'. */
export interface Open {
  readonly at: string;
  /** Minutes after local midnight. */
  readonly minute: number;
  readonly screen: string;
  /** The first screen used in that visit. Only those are kept here. */
  readonly first: boolean;
  readonly dayKind: 'training' | 'rest';
  readonly placeId: string | null;
}

export interface Day {
  readonly now: Date;
  /** In the person's own order, the main one first. */
  readonly sports: Sports;
  /** Sessions of the plan, of today and of other days. A finished one has the status 'done'. */
  readonly planned: readonly Planned[];
  /** Every choice that is still stored, also those of other days. */
  readonly choices: readonly Choice[];
  /** The usual time of each sport, in minutes after midnight. A sport that is not there has none. */
  readonly usualMin: Readonly<Record<string, number>>;
  /** Started and not finished. */
  readonly openSession: Session | null;
  readonly situations: readonly BodyOf<'situation'>[];
  /** The days a weekly check-in was opened. */
  readonly checkIns: readonly string[];
  /** Telic Pro. */
  readonly pro: boolean;
  /** This morning's band. Null: there is no score. */
  readonly band: Band | null;
  /** How do you feel?, 1 rough to 5 great. Null: not answered. */
  readonly feel: number | null;
  readonly healthConnected: boolean;
  readonly opens: readonly Open[];
  /** Where the phone is. Null: location is off or denied, or the place is not known. */
  readonly place: { readonly id: string; readonly name: string; readonly kind: z.infer<typeof PlaceKind> } | null;
  /** Rows of the phone's own table `place_cards`: what was answered to "Show this whenever you're here?". */
  readonly placeCards: readonly {
    readonly placeId: string;
    readonly card: string;
    readonly answer: 'yes' | 'no' | null;
    readonly ignored: number;
    readonly at: string;
  }[];
  /** The card that a notification or a widget named, when the app was opened from one. */
  readonly openedFrom: { readonly card: string; readonly at: string } | null;
  /** Only the settings that were changed, by their key in src/contracts/settings.ts. */
  readonly settings: Readonly<Record<string, string | number | boolean>>;
}

/** A Wednesday. */
export const WEDNESDAY = '2026-12-16';
export const MONDAY = '2026-12-14';
export const YESTERDAY = '2026-12-15';
export const TOMORROW = '2026-12-17';

/** The local time on a day. */
export const at = (clock: string, day = WEDNESDAY): Date => {
  const [h, m] = clock.split(':').map(Number);
  const d = startOfDay(day);
  d.setHours(h!, m, 0, 0);
  return d;
};
export const minuteOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

export const doing = (...sports: readonly (readonly [id: string, name: string])[]): Sports =>
  sports.map(([id, name]) => ({ id, name, aim: null, fixedDays: [] }));
export const CLIMBS = ['climb', 'Climbing'] as const;
export const BIKES = ['bike', 'Biking'] as const;
export const MOBILITY = ['mobility', 'Mobility'] as const;
export const LIFTS = ['lift', 'Lifting'] as const;

export const planned = (over: Partial<Planned> = {}): Planned => ({
  id: 'boulder',
  day: WEDNESDAY,
  order: 0,
  sportId: 'climb',
  routineId: null,
  title: 'Boulder',
  style: 'boulder',
  minutes: 90,
  effort: 'moderate',
  fixed: false,
  status: 'planned',
  offer: null,
  ...over,
});
export const BOULDER = planned();
export const RIDE = planned({
  id: 'ride',
  order: 1,
  sportId: 'bike',
  title: 'Easy ride',
  style: null,
  minutes: 60,
  effort: 'easy',
});
export const UPPER = planned({ id: 'upper', sportId: 'lift', routineId: 'upper', title: 'Upper', style: null, minutes: 52 });

/** Climbs first, then bikes and does mobility. Boulder is planned for today, usually at 18:00. An ordinary day, 1 pm. */
export const aDay = (over: Partial<Day> = {}): Day => ({
  now: at('13:00'),
  sports: doing(CLIMBS, BIKES, MOBILITY),
  planned: [BOULDER],
  choices: [],
  usualMin: { climb: minuteOf('18:00') },
  openSession: null,
  situations: [],
  checkIns: [],
  pro: true,
  band: 'maintain',
  feel: null,
  healthConnected: true,
  opens: [],
  place: null,
  placeCards: [],
  openedFrom: null,
  settings: {},
  ...over,
});

/** The same day for somebody who lifts, with Upper planned. */
export const aLiftingDay = (over: Partial<Day> = {}): Day =>
  aDay({ sports: doing(LIFTS), planned: [UPPER], usualMin: { lift: minuteOf('18:00') }, ...over });

/** The app was opened and this screen was used first, so many days ago. */
export const opened = (ago: number, clock: string, screen: string, over: Partial<Open> = {}): Open => ({
  at: at(clock, addDays(WEDNESDAY, -ago)).toISOString(),
  minute: minuteOf(clock),
  screen,
  first: true,
  dayKind: 'training',
  placeId: null,
  ...over,
});
/** The same open on each of these days. */
export const openedOn = (days: readonly number[], clock: string, screen: string, over: Partial<Open> = {}) =>
  days.map((ago) => opened(ago, clock, screen, over));
/** Recovery at 1 pm on each of the last 10 days: as strong as a habit can be, and not what the clock would show. */
export const HABIT = openedOn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], '13:00', 'recovery');

export const THE_WALL = { id: 'wall-1', name: 'the wall', kind: 'wall' } as const;
export const HOME = { id: 'home-1', name: 'home', kind: 'home' } as const;

export const session = (over: Partial<Session> = {}): Session => ({
  id: 'session-1',
  kind: 'sport',
  title: 'Boulder',
  day: WEDNESDAY,
  startedAt: at('12:30').toISOString(),
  endedAt: null,
  exercises: [],
  run: null,
  mobility: null,
  notes: '',
  sportId: 'climb',
  ...over,
});

/** Sick since yesterday, until the person says otherwise. */
export const SICK: Day['situations'][number] = {
  id: 'sick-1',
  kind: 'sick',
  from: YESTERDAY,
  until: null,
  detail: [],
  minutes: null,
};

/** The app is closed and opened again: only what can be stored is left. */
export const reopened = <T>(stored: T): T => JSON.parse(JSON.stringify(stored)) as T;
