import type { z } from 'zod';

import type { HealthWorkout as HealthWorkoutShape } from '@/contracts/entities/recovery';
import { dayKey } from '@/domain/dates';
import { overlapShare } from '@/domain/lifting/summary';
import { appleTypeName, appleTypesOf } from '@/domain/sports';
import type { DayMetrics } from '@/domain/types';

/** One thing the person did shows once: what Telic logged beside what a Watch or another app put in Apple Health. */

type HealthWorkout = z.infer<typeof HealthWorkoutShape>;

/** What this needs of a session of Telic. The log and the contract both have it. */
export interface LoggedSession {
  readonly id: string;
  readonly kind: string;
  readonly day: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly sportId?: string;
  readonly importKey?: string;
  readonly run: {
    readonly distanceKm: number | null;
    readonly durationSec: number | null;
    readonly avgHr?: number | null;
  } | null;
  readonly sport?: { readonly minutes: number | null; readonly distanceKm?: number | null } | null;
  readonly health?: { readonly workoutId: string | null; readonly kcal: number | null } | null;
}
/** What is shown: the fields of a workout in Health, with the session when Telic has it. */
export type OneSession<S> = HealthWorkout & { readonly session: S | null };

/** Two starts this far apart are still one session. The Watch and Telic are rarely started in the same second. */
export const SAME_START_MS = 120_000;
const startsTogether = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) <= SAME_START_MS;

/** A session from before sports had ids is known by its logger. */
export const sportOf = (s: Pick<LoggedSession, 'kind' | 'sportId'>) => s.sportId ?? s.kind;

interface Timed {
  readonly id?: string;
  readonly start: Date;
  readonly end: Date;
  /** Apple's name of the type, or the same in words. */
  readonly activity: string;
}

/**
 * How well a workout in Health fits a session, lower is better, or null when they are two things. A strength workout that
 * covers more than half of a lifting session is that session, whenever it started: a Watch is often started after the
 * warm-up. A session brought in from another app has a day and no time, so there the day decides.
 */
function fit(s: LoggedSession, w: Timed): number | null {
  if (s.endedAt === null) return null;
  if (w.id !== undefined && s.health?.workoutId === w.id) return -1;
  const mine = { start: new Date(s.startedAt), end: new Date(s.endedAt) };
  if (!appleTypesOf(sportOf(s)).includes(appleTypeName(w.activity))) return null;
  const lift = s.kind === 'lift';
  if (lift && s.importKey) return dayKey(w.start) === s.day ? 2 * SAME_START_MS : null;
  if (startsTogether(mine.start, w.start)) return Math.abs(mine.start.getTime() - w.start.getTime());
  return lift && overlapShare(mine, w) > 0.5 ? SAME_START_MS + 1 : null;
}

/** The first of these that is known. Missing stays missing: it is never 0. */
const known = (values: readonly (number | null | undefined)[]) => values.find((v) => v !== null && v !== undefined) ?? null;

function minutesOf(s: LoggedSession, endedAt: string): number {
  const clock = Math.max(0, (Date.parse(endedAt) - Date.parse(s.startedAt)) / 60_000);
  const moving = s.run?.durationSec ?? null;
  return s.sport?.minutes ?? (moving === null ? clock : moving / 60);
}

function ofSession<S extends LoggedSession>(s: S, endedAt: string, theirs: readonly HealthWorkout[]): OneSession<S> {
  // What a Watch measured comes before Telic's own copy, whose energy is an estimate.
  const measured = [...theirs].sort((a, b) => Number(a.id === s.health?.workoutId) - Number(b.id === s.health?.workoutId));
  return {
    id: s.id,
    day: s.day,
    start: s.startedAt,
    end: endedAt,
    activity: measured[0]?.activity ?? appleTypesOf(sportOf(s))[0],
    minutes: minutesOf(s, endedAt),
    kcal: known([...measured.map((w) => w.kcal), s.health?.kcal]),
    distanceKm: known([s.run?.distanceKm, s.sport?.distanceKm, ...measured.map((w) => w.distanceKm)]),
    avgHr: known([s.run?.avgHr, ...measured.map((w) => w.avgHr)]),
    source: 'Telic',
    session: s,
  };
}

/** One of several copies of a workout, with what it lacks from the others. The one that knows the heart rate leads. */
function ofCopies([first, ...others]: readonly [HealthWorkout, ...HealthWorkout[]]): OneSession<never> {
  const lead = first.avgHr === null ? (others.find((w) => w.avgHr !== null) ?? first) : first;
  const all = [lead, first, ...others];
  return {
    ...lead,
    kcal: known(all.map((w) => w.kcal)),
    distanceKm: known(all.map((w) => w.distanceKm)),
    avgHr: known(all.map((w) => w.avgHr)),
    session: null,
  };
}

/** The workouts of Health, with the copies one app makes of another's put together. */
function copiesTogether(workouts: readonly HealthWorkout[]): [HealthWorkout, ...HealthWorkout[]][] {
  const groups: [HealthWorkout, ...HealthWorkout[]][] = [];
  for (const w of [...workouts].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))) {
    const same = groups.findLast(
      (g) =>
        g[0].activity === w.activity &&
        startsTogether(new Date(g[0].start), new Date(w.start)) &&
        // One app that has two of them saw two: a minute of climbing, and then the next.
        g.every((x) => x.source !== w.source),
    );
    if (same) same.push(w);
    else groups.push([w]);
  }
  return groups;
}

/**
 * Finished sessions of Telic and the workouts read from Apple Health, each thing the person did once, in the order they
 * started. What Telic logged wins, and Health fills in energy, heart rate and distance. A workout goes to one session only,
 * the one it fits best, so nothing is counted twice.
 */
export function mergeWorkouts<S extends LoggedSession>(
  sessions: readonly S[],
  workouts: readonly HealthWorkout[],
): OneSession<S>[] {
  const taken = new Map<S, HealthWorkout[]>();
  const rest: OneSession<S>[] = [];
  for (const copies of copiesTogether(workouts)) {
    let best: { readonly session: S; readonly by: number } | null = null;
    for (const w of copies)
      for (const session of sessions) {
        const by = fit(session, { ...w, start: new Date(w.start), end: new Date(w.end) });
        if (by !== null && (!best || by < best.by)) best = { session, by };
      }
    if (best) taken.set(best.session, [...(taken.get(best.session) ?? []), ...copies]);
    else rest.push(ofCopies(copies));
  }
  const own = sessions.flatMap((s) => (s.endedAt === null ? [] : [ofSession(s, s.endedAt, taken.get(s) ?? [])]));
  return [...own, ...rest].sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * The days Today and Progress are built from, without the workouts that are a session of Telic too. Both add the sessions
 * themselves, so a workout that stayed would count twice.
 */
export function daysWithoutTelicSessions(days: readonly DayMetrics[], sessions: readonly LoggedSession[]): DayMetrics[] {
  return days.map((d) => {
    const workouts = d.workouts.filter((w) => !sessions.some((s) => fit(s, w) !== null));
    return workouts.length === d.workouts.length
      ? d
      : { ...d, workouts, workoutMin: workouts.reduce((sum, w) => sum + w.durationMin, 0) };
  });
}

/**
 * The workout a Watch or another app already saved of this one, so Telic does not save it a second time. Of several the one
 * that fits best.
 */
export function alreadyRecorded(
  mine: { readonly sportId: string; readonly start: Date; readonly end: Date },
  others: readonly (Timed & { readonly id: string })[],
): string | null {
  const session: LoggedSession = {
    id: '',
    kind: mine.sportId,
    day: '',
    startedAt: mine.start.toISOString(),
    endedAt: mine.end.toISOString(),
    run: null,
  };
  const fits = others.flatMap((w) => {
    const by = fit(session, w);
    return by === null ? [] : [{ id: w.id, by, share: overlapShare(mine, w) }];
  });
  return fits.sort((a, b) => a.by - b.by || b.share - a.share)[0]?.id ?? null;
}
