import type { LiftExercise, LiftSet, SetStyle, WeightUnit, WorkoutSession } from '../log';
import { dayKey } from '../dates';
import type { DayMetrics } from '../types';
import { workSets } from './progression';
import { buildExercises, pastFor, sameExercise } from './session';
import { setStats } from './stats';
import { formatRest, formatSets } from './format';
import { inUnit } from './weights';
import type { ExercisePlan, LiftingSettings, Program, Routine } from './types';

const MIN_MS = 60_000;

export interface SessionTotals {
  readonly workSets: number;
  readonly volumeKg: number;
  readonly minutes: number;
}

/** The three figures on the summary. Warm-ups and sets left undone never count. */
export function sessionTotals(s: WorkoutSession): SessionTotals {
  const done = s.exercises.flatMap((e) => workSets(e.sets).filter((x) => x.done));
  const end = s.endedAt ? new Date(s.endedAt).getTime() : new Date(s.startedAt).getTime();
  return {
    workSets: done.length,
    volumeKg: s.exercises.reduce((sum, e) => sum + setStats(e.sets).volumeKg, 0),
    minutes: Math.max(0, Math.round((end - new Date(s.startedAt).getTime()) / MIN_MS)),
  };
}

/** "5:15 to 6:21 PM", or "11:40 AM to 12:50 PM" when the two sides differ. */
export function formatTimeRange(start: Date, end: Date): string {
  const part = (d: Date) => {
    const h = d.getHours();
    return { text: `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')}`, pm: h >= 12 };
  };
  const a = part(start);
  const b = part(end);
  const mark = (p: { pm: boolean }) => (p.pm ? 'PM' : 'AM');
  return a.pm === b.pm ? `${a.text} to ${b.text} ${mark(b)}` : `${a.text} ${mark(a)} to ${b.text} ${mark(b)}`;
}

/** The lift the summary names a next target for: the first big compound, else the first lift. */
export function mainLift(s: WorkoutSession): LiftExercise | null {
  const withSets = s.exercises.filter((e) => workSets(e.sets).some((x) => x.done));
  return withSets.find((e) => e.plan?.liftType === 'compound') ?? withSets[0] ?? null;
}

export interface NextTarget {
  readonly name: string;
  /** "225 × 8, 8, 8, 8" */
  readonly text: string;
}

/**
 * What the main lift asks for next time, built the way the next workout will
 * build it: from the routine as it is now, with a block's next week. Null for a
 * first time or a lift without a plan.
 */
export function nextForMain(
  s: WorkoutSession,
  all: readonly WorkoutSession[],
  unit: WeightUnit,
  settings: LiftingSettings,
  routine: Routine | null = null,
  program: Program | null = null,
): NextTarget | null {
  const e = mainLift(s);
  return e ? nextFor(e, s, all, unit, settings, routine, program) : null;
}

/** The same, for any lift of the workout. */
function nextFor(
  e: LiftExercise,
  s: WorkoutSession,
  all: readonly WorkoutSession[],
  unit: WeightUnit,
  settings: LiftingSettings,
  routine: Routine | null,
  program: Program | null,
): NextTarget | null {
  if (!e.plan) return null;
  const plans = routine?.exercises.some((p) => sameExercise(p, e)) ? routine.exercises : [e.plan];
  const week = s.program?.week ?? null;
  const block = program?.kind === 'block' ? program.block : null;
  const running = block !== null && week !== null && (block.week === week || block.week === week + 1);
  // Looking back at an old workout shows what it led to, not today's target.
  const upTo = [...all.filter((x) => x.id !== s.id && x.startedAt < s.startedAt), s];
  const built = buildExercises({
    plans,
    sessions: upTo,
    unit,
    settings,
    block: running && week + 1 <= block.weeks ? { weeks: block.weeks, week: week + 1, done: [] } : null,
  }).find((b) => sameExercise(b.exercise, e));
  if (!built || built.reason === 'first-time') return null;
  return { name: e.name, text: formatSets(workSets(built.exercise.sets), unit) };
}

export interface LiftResult {
  readonly name: string;
  /** "205 × 8, 8, 8, 7" */
  readonly did: string;
  /** "205 × 8, 8, 8, 8", what next time asks for. */
  readonly next: string | null;
  /** Against last time: "+5 lb", "+2 reps", "Same", or "First time". */
  readonly change: string;
}

const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;

/** Heaviest weight first; at the same weight, the reps of the sets both days have. */
function changeSince(now: readonly LiftSet[], then: readonly LiftSet[], unit: WeightUnit): string {
  const top = (sets: readonly LiftSet[]) => Math.max(0, ...sets.map((x) => (x.weightKg === null ? 0 : inUnit(x.weightKg, unit))));
  const weight = Math.round((top(now) - top(then)) * 100) / 100;
  if (weight !== 0) return `${signed(weight)} ${unit}`;
  const n = Math.min(now.length, then.length);
  const reps = (sets: readonly LiftSet[]) => sets.slice(0, n).reduce((sum, x) => sum + (x.reps ?? 0), 0);
  const more = reps(now) - reps(then);
  return more === 0 ? 'Same' : `${signed(more)} ${Math.abs(more) === 1 ? 'rep' : 'reps'}`;
}

/** Every lift that was done: what was done, against last time, and what next time asks for. */
export function liftResults(
  s: WorkoutSession,
  all: readonly WorkoutSession[],
  unit: WeightUnit,
  settings: LiftingSettings,
  routine: Routine | null = null,
  program: Program | null = null,
): LiftResult[] {
  const earlier = all.filter((x) => x.id !== s.id && x.startedAt < s.startedAt);
  return s.exercises.flatMap((e) => {
    const done = workSets(e.sets).filter((x) => x.done);
    if (done.length === 0) return [];
    const before = workSets(pastFor(earlier, e)[0]?.exercise.sets ?? []).filter((x) => x.done);
    return [
      {
        name: e.name,
        did: formatSets(done, unit),
        next: nextFor(e, s, all, unit, settings, routine, program)?.text ?? null,
        change: before.length ? changeSince(done, before, unit) : 'First time',
      },
    ];
  });
}

/** Bodyweight lifts show added weight with a plus: "+30 × 8". */
export const addsWeight = (equipment: string | undefined) =>
  equipment === 'pull_up_bar' || equipment === 'dip_station' || equipment === 'bodyweight' || equipment === 'rings';

// ----- routine changes -----------------------------------------------------

export type RoutineChange =
  | { readonly kind: 'added'; readonly plan: ExercisePlan; readonly sets: number }
  | { readonly kind: 'removed'; readonly key: string; readonly name: string }
  | { readonly kind: 'swapped'; readonly key: string; readonly from: string; readonly plan: ExercisePlan }
  | { readonly kind: 'sets'; readonly key: string; readonly name: string; readonly delta: number }
  | { readonly kind: 'rest'; readonly key: string; readonly name: string; readonly restSec: number }
  | { readonly kind: 'lastSet'; readonly key: string; readonly name: string; readonly style: SetStyle | null };

/**
 * What the user changed while lifting, compared with what the session was built
 * from. A block week's extra sets are part of the build, so they are not changes.
 * Nothing in a deload or for a session without a routine.
 */
export function routineChanges(session: WorkoutSession, routine: Routine | null): RoutineChange[] {
  if (!routine || session.program?.deload) return [];
  const inSession = new Map(session.exercises.flatMap((e) => (e.plan ? [[e.plan.key, e] as const] : [])));
  const inRoutine = new Set(routine.exercises.map((p) => p.key));

  const removed = routine.exercises.filter((p) => !inSession.has(p.key));
  const worked = session.exercises.filter((e) => e.plan && !inRoutine.has(e.plan.key) && workSets(e.sets).some((x) => x.done));

  const changes: RoutineChange[] = [];
  // Swapped part way: the first lift keeps its done sets, and says which lift took over.
  const tookOver = new Set<LiftExercise>();
  for (const p of routine.exercises) {
    const by = worked.find((e) => e.plan!.key === inSession.get(p.key)?.swappedFor);
    if (!by) continue;
    tookOver.add(by);
    changes.push({ kind: 'swapped', key: p.key, from: p.name, plan: by.plan! });
  }
  const added = worked.filter((e) => !tookOver.has(e));
  const swaps = Math.min(removed.length, added.length);
  for (let i = 0; i < swaps; i++)
    changes.push({ kind: 'swapped', key: removed[i]!.key, from: removed[i]!.name, plan: added[i]!.plan! });
  for (const p of removed.slice(swaps)) changes.push({ kind: 'removed', key: p.key, name: p.name });
  for (const e of added.slice(swaps)) changes.push({ kind: 'added', plan: e.plan!, sets: workSets(e.sets).length });

  for (const p of routine.exercises) {
    const e = inSession.get(p.key);
    if (!e?.plan || e.swappedFor) continue;
    const delta = workSets(e.sets).length - e.plan.sets;
    if (delta !== 0) changes.push({ kind: 'sets', key: p.key, name: p.name, delta });
    if (e.plan.restSec !== null && e.plan.restSec !== p.restSec)
      changes.push({ kind: 'rest', key: p.key, name: p.name, restSec: e.plan.restSec });
    const work = workSets(e.sets);
    // Sets added after the plan's marked set are plain, so its mark is looked for further back.
    const marked = delta > 0 && p.lastSet ? work.findLast((x) => x.style) : work.at(-1);
    const style = marked?.style ?? null;
    // With fewer sets, a plain last set says nothing about the plan's. A marked one was chosen.
    if ((delta >= 0 || style !== null) && style !== (p.lastSet ?? null))
      changes.push({ kind: 'lastSet', key: p.key, name: p.name, style });
  }
  return changes;
}

/** The routine with the changes kept. */
export function applyChanges(routine: Routine, changes: readonly RoutineChange[]): Routine {
  let exercises = [...routine.exercises];
  for (const c of changes) {
    if (c.kind === 'removed') exercises = exercises.filter((p) => p.key !== c.key);
    else if (c.kind === 'sets')
      exercises = exercises.map((p) => (p.key === c.key ? { ...p, sets: Math.max(1, p.sets + c.delta) } : p));
    else if (c.kind === 'rest') exercises = exercises.map((p) => (p.key === c.key ? { ...p, restSec: c.restSec } : p));
    else if (c.kind === 'lastSet')
      exercises = exercises.map((p) => {
        if (p.key !== c.key) return p;
        const { lastSet: _lastSet, ...rest } = p;
        return c.style ? { ...rest, lastSet: c.style } : rest;
      });
    else if (c.kind === 'swapped')
      exercises = exercises.map((p) => (p.key === c.key ? { ...c.plan, warmups: null, sets: p.sets, superset: p.superset } : p));
    else exercises.push({ ...c.plan, warmups: null, sets: Math.max(1, c.sets) });
  }
  return { ...routine, exercises };
}

const lower = (s: string) => s.toLowerCase();
const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** One short sentence per change: "You added a set of lateral raises." */
export function describeChange(c: RoutineChange): string {
  switch (c.kind) {
    case 'added':
      return `You added ${lower(c.plan.name)}.`;
    case 'removed':
      return `You removed ${lower(c.name)}.`;
    case 'swapped':
      return `You swapped ${lower(c.from)} for ${lower(c.plan.name)}.`;
    case 'sets':
      return c.delta > 0
        ? `You added ${count(c.delta, 'a set', 'sets')} of ${lower(c.name)}.`
        : `You removed ${count(-c.delta, 'a set', 'sets')} of ${lower(c.name)}.`;
    case 'rest':
      return `You set the rest after ${lower(c.name)} to ${formatRest(c.restSec)}.`;
    case 'lastSet':
      return c.style === 'failure'
        ? `You took the last set of ${lower(c.name)} to failure.`
        : `You made the last set of ${lower(c.name)} a ${c.style === 'drop' ? 'drop set' : 'normal set'}.`;
  }
}

/** The question under the figures: "You added a set of lateral raises. Keep it in Upper?" */
export function changesQuestion(changes: readonly RoutineChange[], routineName: string): string {
  const shown = changes.slice(0, 3).map(describeChange).join(' ');
  const more = changes.length > 3 ? ` And ${changes.length - 3} more.` : '';
  return `${shown}${more} Keep ${changes.length === 1 ? 'it' : 'them'} in ${routineName}?`;
}

// ----- Apple Health ---------------------------------------------------------

export interface TimedWorkout {
  readonly id: string;
  readonly start: Date;
  readonly end: Date;
  readonly strength: boolean;
}

const span = (a: { start: Date; end: Date }) => Math.max(0, a.end.getTime() - a.start.getTime());

/** How much of `mine` is covered by `other`, from 0 to 1. */
export function overlapShare(mine: { start: Date; end: Date }, other: { start: Date; end: Date }): number {
  const length = span(mine);
  if (length === 0) return 0;
  const from = Math.max(mine.start.getTime(), other.start.getTime());
  const to = Math.min(mine.end.getTime(), other.end.getTime());
  return Math.max(0, to - from) / length;
}

/** A strength workout from another app or a Watch that covers more than half of this one. The best match wins. */
export function findRecorded(mine: { start: Date; end: Date }, others: readonly TimedWorkout[]): TimedWorkout | null {
  let best: TimedWorkout | null = null;
  let bestShare = 0.5;
  for (const o of others) {
    const share = o.strength ? overlapShare(mine, o) : 0;
    if (share > bestShare) {
      best = o;
      bestShare = share;
    }
  }
  return best;
}

export const isStrengthName = (activity: string) => /strength|weight|lift/i.test(activity);

interface ImportedWorkout {
  readonly id?: string;
  readonly start: Date;
  readonly end: Date;
  readonly activity: string;
}

/**
 * Imported workouts without the ones Telic already counts: the Health copy of a
 * Telic session (same id as `health.workoutId`), and a strength workout that
 * covers more than half of a lifting session, such as the Watch's. A session
 * imported from another app has a day but no time, so there the day decides.
 */
export function withoutOwnWorkouts<W extends ImportedWorkout>(workouts: readonly W[], sessions: readonly WorkoutSession[]): W[] {
  const own = sessions.filter((s) => s.kind === 'lift' && s.endedAt !== null);
  const linked = new Set(own.flatMap((s) => (s.health?.workoutId ? [s.health.workoutId] : [])));
  const importedDays = new Set<string>(own.filter((s) => s.importKey).map((s) => s.day));
  return workouts.filter((w) => {
    if (w.id && linked.has(w.id)) return false;
    if (!isStrengthName(w.activity)) return true;
    if (importedDays.has(dayKey(w.start))) return false;
    return !own.some((s) => overlapShare({ start: new Date(s.startedAt), end: new Date(s.endedAt!) }, w) > 0.5);
  });
}

/** The same, applied to the days Today and Progress are built from. */
export function daysWithoutOwnWorkouts(days: readonly DayMetrics[], sessions: readonly WorkoutSession[]): DayMetrics[] {
  return days.map((d) => {
    const workouts = withoutOwnWorkouts(d.workouts, sessions);
    return workouts.length === d.workouts.length
      ? d
      : { ...d, workouts, workoutMin: workouts.reduce((a, w) => a + w.durationMin, 0) };
  });
}

/** Only a session finished a moment ago, never saved to Health, is written (and asked about). Older ones are just history. */
export const FRESH_MS = 6 * 60 * MIN_MS;

export function isFresh(s: WorkoutSession, nowMs: number): boolean {
  if (s.kind !== 'lift' || !s.endedAt || s.health || s.importKey) return false;
  return nowMs - new Date(s.endedAt).getTime() < FRESH_MS;
}
