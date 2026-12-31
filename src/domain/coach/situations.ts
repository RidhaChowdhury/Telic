import type { BodyOf } from '@/contracts/records';
import type { BodyPart } from '@/contracts/safety';

import { addDays } from '../dates';
import { lighterSets, toFiveMinutes } from '../lifting/lighter';
import type { Exercise, ExercisePlan, LiftingSettings, Routine } from '../lifting/types';
import { HURTING_ASK_DAYS } from '../today/limits';
import { easierMinutes, lighterVersion } from '../today/session';
import type { DayKey } from '../types';
import { HURT_NOTE, isBodyPart, loads, sportLoad } from './hurting';
import { fitLifts, liftMinutes, unpaired } from './shorter';
import { forTrip, TRIP_KIT } from './travel';

/**
 * The coach's quick changes, without a model: something hurts, sick, I'm back, travelling, short on time. Each is a record
 * of what is true. The plan stays as the person made it, and `fittedPlan` works out the sessions there will be, so the
 * normal plan is back as soon as a record is over or put back. None of them can make a session longer or harder.
 */

type Planned = BodyOf<'planned'>;
type Situation = BodyOf<'situation'>;

/** The first week after a pause is easier, and so long is a pause ago that still counts. */
const EASIER_DAYS = 7;
/** What a stored situation can hold. */
const MINUTES = { least: 5, most: 180 } as const;
/** With less than this left of a short day, a further session is not started. */
const LEAST_FOR_ANOTHER_MIN = 20;

export interface Plan {
  readonly planned: readonly Planned[];
  readonly routines: readonly Routine[];
  readonly situations: readonly Situation[];
  readonly library: readonly Exercise[];
  readonly settings: LiftingSettings;
  /** The person's day now. With it, pain and sickness still count after a change of time zone turned the date back. */
  readonly today?: DayKey;
}

/** A session as it will be. `lifts` is empty for other sports. */
export type Fitted = Planned & { readonly lifts: readonly ExercisePlan[] };

/** It has no end: Today asks after a week whether it still hurts. The plan is changed for the first 7 days. */
export function somethingHurts({ id, part, day }: { readonly id: string; readonly part: BodyPart; readonly day: DayKey }): {
  readonly situation: Situation;
  readonly note: string;
} {
  return { situation: { id, kind: 'hurting', from: day, until: null, detail: [part], minutes: null }, note: HURT_NOTE };
}

export function travelling(trip: {
  readonly id: string;
  readonly from: DayKey;
  /** The last day away. */
  readonly until: DayKey;
  readonly equipment: keyof typeof TRIP_KIT;
}): Situation {
  return { id: trip.id, kind: 'travel', from: trip.from, until: trip.until, detail: [trip.equipment], minutes: null };
}

export function shortOnTime({
  id,
  day,
  minutes,
}: {
  readonly id: string;
  readonly day: DayKey;
  readonly minutes: number;
}): Situation {
  const held = Math.min(MINUTES.most, Math.max(MINUTES.least, Math.floor(minutes)));
  return { id, kind: 'short-on-time', from: day, until: day, detail: [], minutes: held };
}

/**
 * Ends every pause that is not over. Its last day is the day before. One that seems to start later was said today, in a time
 * zone where it was already the next day, so it ends too.
 */
export const imBack = (situations: readonly Situation[], day: DayKey): Situation[] =>
  situations.map((s) => (s.kind === 'sick' && (s.until === null || s.until >= day) ? { ...s, until: addDays(day, -1) } : s));

/** Pain and sickness are said on the day they begin, so none of them starts after today. A trip can. */
const begunBy = (situations: readonly Situation[], today: DayKey): Situation[] =>
  situations.map((s) => ((s.kind === 'hurting' || s.kind === 'sick') && s.from > today ? { ...s, from: today } : s));

const covers = (s: Situation, day: DayKey) => s.from <= day && (s.until === null || day <= s.until);

function hurtOn(situations: readonly Situation[], day: DayKey): BodyPart[] {
  return situations
    .filter((s) => s.kind === 'hurting' && covers({ ...s, until: s.until ?? addDays(s.from, HURTING_ASK_DAYS - 1) }, day))
    .flatMap((s) => s.detail.filter(isBodyPart));
}

const hurts = (parts: readonly BodyPart[], id: string, library: readonly Exercise[]) =>
  parts.some((part) =>
    loads(
      part,
      id,
      library.find((e) => e.id === id),
    ),
  );

function outOn(lifts: readonly ExercisePlan[], situations: readonly Situation[], day: DayKey, library: readonly Exercise[]) {
  const parts = hurtOn(situations, day);
  return lifts.filter((l) => hurts(parts, l.exerciseId, library));
}

/** The lifts that are out today because something hurts, for the screen that names them. */
export const takenOut = (
  lifts: readonly ExercisePlan[],
  situations: readonly Situation[],
  today: DayKey,
  library: readonly Exercise[],
): ExercisePlan[] => outOn(lifts, begunBy(situations, today), today, library);

/** The kit of the trip that day, or null at home. */
function kitOn(situations: readonly Situation[], day: DayKey): readonly string[] | null {
  const trips = situations.filter((s) => s.kind === 'travel' && covers(s, day));
  if (trips.length === 0) return null;
  return trips.every((s) => s.detail.includes('hotel')) ? TRIP_KIT.hotel : TRIP_KIT.none;
}

const isBack = (situations: readonly Situation[], day: DayKey) =>
  situations.some((s) => s.kind === 'sick' && s.until !== null && day > s.until && day <= addDays(s.until, EASIER_DAYS));

/** A changed session. The lighter version that was offered was made for the whole one, so it goes. */
function changed(s: Fitted, lifts: readonly ExercisePlan[], minutes: number | null): Fitted {
  return {
    ...s,
    lifts,
    minutes,
    offer: null,
    ...(s.sets ? { sets: Object.fromEntries(lifts.map((l) => [l.key, l.sets])) } : {}),
  };
}

/**
 * Minutes a kilometre that nobody beats, to tell a distance that cannot fit a day from one that may. A sport that is not
 * here is taken to be as fast as a bike.
 */
const FASTEST_MIN_PER_KM: Readonly<Record<string, number>> = { run: 2.5, walk: 5, hike: 5, swim: 9, row: 2.5, bike: 1 };

/** So many minutes in place of the planned ones, and the distance with them. Never longer, farther or harder. */
function shortened(s: Fitted, minutes: number): Fitted {
  if (s.minutes !== null) {
    if (s.minutes <= minutes) return s;
    const distance = s.distanceKm ? { distanceKm: (s.distanceKm * minutes) / s.minutes } : {};
    return { ...s, ...distance, minutes, offer: null };
  }
  // With no planned minutes, giving it the minutes of the day could make it longer. Only a distance that nobody covers in
  // them is surely longer than the day, and then the minutes alone are shorter than what was planned.
  const tooFar = (s.distanceKm ?? 0) * (FASTEST_MIN_PER_KM[s.sportId] ?? 1) > minutes;
  return tooFar ? { ...s, distanceKm: null, minutes, offer: null } : s;
}

const shorterOf = (a: number | null, b: number) => (a === null ? null : Math.min(a, b));

/** Null: it is taken out. */
function withoutPain(s: Fitted, plan: Plan): Fitted | null {
  // Lifting goes lift by lift. A lifting session with no lifts to go by is a session like any other.
  if (s.lifts.length > 0) return s;
  const load = hurtOn(plan.situations, s.day).map((part) => sportLoad(part, s.sportId));
  if (load.includes('hard')) return null;
  if (!load.includes('little')) return s;
  const { reason: _reason, from: _from, ...easy } = lighterVersion({ ...s, offer: null }, 'Something hurts');
  return { ...s, ...easy, effort: 'easy', offer: null };
}

function liftsOn(s: Fitted, plan: Plan): Fitted | null {
  if (s.lifts.length === 0) return s;
  const out = outOn(s.lifts, plan.situations, s.day, plan.library);
  let lifts = s.lifts.filter((l) => !out.includes(l));
  const kit = kitOn(plan.situations, s.day);
  if (kit) {
    const parts = hurtOn(plan.situations, s.day);
    lifts = forTrip(lifts, { library: plan.library, kit, hurts: (e) => parts.some((part) => loads(part, e.id, e)) });
  }
  // One lift is no session, when pain is why there is only one.
  if (lifts.length === 0 || (out.length > 0 && lifts.length === 1)) return null;
  if (lifts.length === s.lifts.length && lifts.every((l, i) => l === s.lifts[i])) return s;
  const paired = unpaired(lifts);
  return changed(s, paired, shorterOf(s.minutes, liftMinutes(paired, plan.settings)));
}

/**
 * Half the time, as an easier version on Today. That keeps at least 20 minutes, so a session as short as that is cut by a
 * quarter instead: in the first week back every session is shorter.
 */
function minutesBack(minutes: number): number {
  const half = easierMinutes(minutes);
  return half < minutes ? half : Math.min(minutes, Math.max(MINUTES.least, toFiveMinutes(Math.floor(minutes * 0.75))));
}

function easedAfterPause(s: Fitted, plan: Plan): Fitted {
  if (!isBack(plan.situations, s.day)) return s;
  if (s.lifts.length === 0) {
    const gentler: Fitted = { ...s, effort: s.effort === 'hard' ? 'moderate' : s.effort, offer: null };
    if (s.minutes !== null) return shortened(gentler, minutesBack(s.minutes));
    return s.distanceKm ? { ...gentler, distanceKm: s.distanceKm / 2 } : gentler;
  }
  const lifts = s.lifts.map((l) => ({ ...l, sets: lighterSets(l.sets) }));
  return changed(s, lifts, shorterOf(s.minutes, liftMinutes(lifts, plan.settings)));
}

/** One session in the minutes that are left of the day. Null: it does not fit. */
function cutTo(s: Fitted, left: number, settings: LiftingSettings): Fitted | null {
  if (s.lifts.length > 0) {
    const takes = liftMinutes(s.lifts, settings);
    if (takes <= left && (s.minutes === null || s.minutes <= left)) return s;
    const lifts = takes <= left ? s.lifts : fitLifts(s.lifts, left, settings);
    return lifts.length === 0 ? null : changed(s, lifts, Math.min(left, s.minutes ?? left, liftMinutes(lifts, settings)));
  }
  return shortened(s, left);
}

/** All sessions of a short day together fit in its minutes. A class on a fixed time is counted first. */
function inTime(sessions: readonly Fitted[], plan: Plan): Fitted[] {
  const budgets = new Map<DayKey, number>();
  for (const s of plan.situations) {
    if (s.kind !== 'short-on-time' || s.minutes === null) continue;
    budgets.set(s.from, Math.min(s.minutes, budgets.get(s.from) ?? s.minutes));
  }
  const cut = new Map<Fitted, Fitted | null>();
  for (const [day, minutes] of budgets) {
    let left = minutes;
    const open = sessions
      .filter((s) => s.day === day && s.status === 'planned')
      .sort((a, b) => Number(b.fixed) - Number(a.fixed) || a.order - b.order);
    for (const s of open) {
      // The first session takes what there is, however short the day.
      const least = left === minutes ? MINUTES.least : LEAST_FOR_ANOTHER_MIN;
      const fitted = left < least ? null : cutTo(s, left, plan.settings);
      cut.set(s, fitted);
      left -= fitted ? (fitted.minutes ?? liftMinutes(fitted.lifts, plan.settings)) : 0;
    }
  }
  return sessions.flatMap((s) => {
    const to = cut.get(s);
    return to === undefined ? [s] : to ? [to] : [];
  });
}

function liftsOf(p: Planned, routines: readonly Routine[]): ExercisePlan[] {
  const routine = routines.find((r) => r.id === p.routineId);
  return (routine?.exercises ?? []).flatMap((e) => {
    const sets = p.sets?.[e.key] ?? e.sets;
    return sets > 0 ? [sets === e.sets ? e : { ...e, sets }] : [];
  });
}

/**
 * The sessions there will be, with every situation counted in. One that is taken out is not in the list, and a day without
 * a session is a rest day. What is done or skipped stays as it was.
 */
export function fittedPlan(stored: Plan): Fitted[] {
  const plan = stored.today ? { ...stored, situations: begunBy(stored.situations, stored.today) } : stored;
  const sessions = plan.planned.flatMap((p): Fitted[] => {
    const s: Fitted = { ...p, lifts: liftsOf(p, plan.routines) };
    if (p.status !== 'planned') return [s];
    if (plan.situations.some((x) => x.kind === 'sick' && covers(x, p.day))) return [];
    const sound = withoutPain(s, plan);
    const there = sound && liftsOn(sound, plan);
    return there ? [easedAfterPause(there, plan)] : [];
  });
  return inTime(sessions, plan);
}
