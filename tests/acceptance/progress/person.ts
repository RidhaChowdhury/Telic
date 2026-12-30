import type { z } from 'zod';

import type { WorkoutSession } from '@/contracts/entities/training';
import type { BodyOf } from '@/contracts/records';
import { addDays, daysBetween } from '@/domain/dates';

/**
 * Somebody invented, and what the rules of Progress are told about them. Everything is in the shapes of the contract.
 *
 *   weightTrend(measures)       -> [{ day, kg }]: the trend of the weigh-ins, oldest first, at most one for each day
 *   progressPage(person)        -> what the page shows, below
 *   stepHandle(handle, way)     -> the day the handle goes to when VoiceOver swipes 'up' or 'down' on it: a week later or
 *                                  earlier, as drawn, and never past its two ends
 *
 *   progressPage gives { headline, weighIn, handle, chart, rows }:
 *     headline   the line under the title
 *     weighIn    whether Weigh in is offered as a row
 *     handle     { day, first, last }: where the date handle is, and the first and last day it can go to. Null: there is none
 *     chart      { trend, path, target, says }
 *                  trend    the trend in kg, in stretches: [[{ day, kg }, ...], ...]. Each stretch is drawn as one line, and
 *                           nothing is drawn between two of them
 *                  path     the line of the plan, or null when none is drawn
 *                  target   where it ends, or null when none is drawn
 *                  says     the spoken sentence of the chart
 *     rows       { id, name, then, now, says, ... } from top to bottom. A sport has its own id, the others are 'recovery', 'sleep',
 *                'food' and, once the check-in can be opened, 'check-in'. `then` is what the row shows for the day of the
 *                handle, `now` for today, both as text: a value that is not known is said in words. `says` is spoken, with
 *                both of them and the date of the handle
 */
export type Measure = BodyOf<'measure'>;
export type Session = z.infer<typeof WorkoutSession>;

export interface Person {
  readonly today: string;
  /** The day the handle was left on. Null: the page was never opened. */
  readonly since: string | null;
  /** In the person's own order, the main one first. */
  readonly sports: BodyOf<'sports'>['sports'];
  /** Everything on the body that was measured, not only weight. */
  readonly measures: readonly Measure[];
  /** The goal in force. */
  readonly goal: BodyOf<'goal'> | null;
  /** The plan of that goal, as cutPath gives it: weeks after goal.startedOn, straight between its points. Null: no plan. */
  readonly line: readonly { readonly week: number; readonly weightKg: number }[] | null;
  /** Finished sessions of every sport. */
  readonly sessions: readonly Session[];
  readonly days: readonly BodyOf<'day'>[];
  readonly nights: readonly BodyOf<'night'>[];
  /** Pregnant, or under 18. */
  readonly noLossTargets: boolean;
  /** Only the settings that were changed, by their key in src/contracts/settings.ts. */
  readonly settings: Readonly<Record<string, string | number | boolean>>;
}

/** Both are Sundays, 8 weeks apart. */
export const START = '2026-10-25';
export const TODAY = '2026-12-20';
export const day = (n: number) => addDays(START, n);
export const EIGHT_WEEKS = daysBetween(START, TODAY);

export const lb = (pounds: number) => pounds * 0.45359237;
const MILE_KM = 1.609344;

export const weighed = (on: string, kg: number, time = '07:10', over: Partial<Measure> = {}): Measure => ({
  id: `m-${on}-${time.replace(':', '')}`,
  kind: 'weight',
  day: on,
  at: `${on}T${time}:00.000Z`,
  value: kg,
  source: 'typed',
  ...over,
});
/** The same weight every morning, so that any way to smooth it gives this very weight. */
export const steady = (kg: number, days: readonly string[] = EIGHT_WEEKS) => days.map((d) => weighed(d, kg));

/** What a scale reads beside the real weight, in pounds. */
export const WOBBLE = [0.2, -0.4, 0.3, 0, -0.3, 0.4, -0.2, 0.1, -0.1, 0.4, -0.4, 0.2, -0.2, 0];
/** 180 lb at the start, and a pound less every week. */
export const FALLING = EIGHT_WEEKS.map((d, n) => weighed(d, lb(180 - n / 7 + WOBBLE[n % WOBBLE.length]!)));

export const goalOf = (over: Partial<BodyOf<'goal'>> = {}): BodyOf<'goal'> => ({
  id: 'goal-1',
  direction: 'lose',
  startedOn: START,
  endedOn: null,
  startWeightKg: lb(180),
  landKg: { low: lb(163), high: lb(165) },
  pace: { low: 0.4, high: 0.7 },
  watch: ['weight'],
  holds: false,
  better: [],
  ...over,
});
/** From 180 lb down to 164, a pound a week: 172 lb today. */
export const LINE = [
  { week: 0, weightKg: lb(180) },
  { week: 16, weightKg: lb(164) },
];

export const doing = (...sports: readonly (readonly [id: string, name: string])[]): Person['sports'] =>
  sports.map(([id, name]) => ({ id, name, aim: null, fixedDays: [] }));
export const CLIMBS = ['climb', 'Climbing'] as const;
export const BIKES = ['bike', 'Biking'] as const;
export const MOBILITY = ['mobility', 'Mobility'] as const;
export const LIFTS = ['lift', 'Lifting'] as const;

export const session = (on: string, sportId: string, minutes: number, over: Partial<Session> = {}): Session => ({
  id: `${sportId.replace(':', '-')}-${on}`,
  kind: 'sport',
  title: sportId,
  day: on,
  startedAt: `${on}T17:00:00.000Z`,
  endedAt: new Date(Date.parse(`${on}T17:00:00.000Z`) + minutes * 60_000).toISOString(),
  exercises: [],
  run: null,
  mobility: null,
  notes: '',
  sportId,
  sport: { minutes, style: null },
  effort: { value: 6, guessed: false },
  ...over,
});
export const climb = (on: string, grade: string, sends: number) =>
  session(on, 'climb', 90, {
    sport: {
      minutes: 90,
      style: 'boulder',
      climbs: Array.from({ length: sends }, (_, i) => ({
        grade,
        scale: 'v' as const,
        sent: true,
        at: `${on}T17:${10 + i * 5}:00.000Z`,
      })),
    },
  });
export const ride = (on: string, miles: number) =>
  session(on, 'bike', miles * 4, { sport: { minutes: miles * 4, style: null, distanceKm: miles * MILE_KM } });
export const mobility = (on: string, minutes: number) =>
  session(on, 'mobility', minutes, { kind: 'mobility', mobility: { routineId: 'hips-and-back', done: [] }, sport: null });
export const lifted = (on: string) =>
  session(on, 'lift', 50, {
    kind: 'lift',
    title: 'Upper',
    sport: null,
    exercises: [{ name: 'Barbell Bench Press', exerciseId: 'bench-press', sets: [{ weightKg: 80, reps: 8, done: true }] }],
  });

/**
 * The 8 weeks have two halves. Until day 23 everything is lower than after it, and level within each half, so that a number for
 * a date in one of them is the same however it is averaged. Each week has the same sessions on the same weekdays, and both
 * START and TODAY end a week.
 *
 *              until day 23         after it
 *   Climbing   Tue and Thu, 2 sends of V3 each   3 sends of V4 each
 *   Biking     20 mi on Saturday    30 mi
 *   Mobility   20 min on Wednesday  40 min
 *   Recovery   60                   75
 *   Sleep      7 hours              8 hours
 *   Food       2,400 kcal           2,800 kcal
 */
export const SWITCH = 24;
/** A Sunday in the first half. */
export const EARLY = day(21);

const WEEKS = [0, 1, 2, 3, 4, 5, 6, 7];
const both = <T>(n: number, before: T, after: T) => (n < SWITCH ? before : after);
const SESSIONS = WEEKS.flatMap((w) => {
  const [tue, wed, thu, sat] = [2, 3, 4, 6].map((n) => w * 7 + n) as [number, number, number, number];
  return [
    climb(day(tue), both(tue, 'V3', 'V4'), both(tue, 2, 3)),
    mobility(day(wed), both(wed, 20, 40)),
    climb(day(thu), both(thu, 'V3', 'V4'), both(thu, 2, 3)),
    ride(day(sat), both(sat, 20, 30)),
  ];
});
export const summary = (on: string, over: Partial<BodyOf<'day'>> = {}): BodyOf<'day'> => ({
  day: on,
  score: null,
  band: null,
  confidence: 'none',
  hrvMs: null,
  hrvKind: null,
  restingHr: null,
  steps: null,
  activeKcal: null,
  trainedMin: 0,
  load: null,
  kcal: null,
  proteinG: null,
  waterMl: null,
  ...over,
});
const DAYS = EIGHT_WEEKS.map((d, n) =>
  summary(d, { score: both(n, 60, 75), band: 'maintain', confidence: 'full', kcal: both(n, 2400, 2800), proteinG: 140 }),
);
const NIGHTS = EIGHT_WEEKS.map((d, n) => {
  const asleepMin = both(n, 420, 480);
  const end = `${d}T06:40:00.000Z`;
  const start = new Date(Date.parse(end) - asleepMin * 60_000).toISOString();
  return { day: d, start, end, asleepMin, inBedMin: asleepMin, source: 'watch', stages: [] };
});

/** Climbs first, then bikes and does mobility. 8 weeks into a cut, and on the path. */
export const aPerson = (over: Partial<Person> = {}): Person => ({
  today: TODAY,
  since: EARLY,
  sports: doing(CLIMBS, BIKES, MOBILITY),
  measures: FALLING,
  goal: goalOf(),
  line: LINE,
  sessions: SESSIONS,
  days: DAYS,
  nights: NIGHTS,
  noLossTargets: false,
  settings: {},
  ...over,
});

/** Set up this morning, and nothing was logged or measured yet. */
export const newPerson = (over: Partial<Person> = {}): Person =>
  aPerson({ since: null, measures: [], goal: null, line: null, sessions: [], days: [], nights: [], ...over });

/** Every text in an answer, without the names of its fields. */
export const texts = (x: unknown): string[] =>
  typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : [];
