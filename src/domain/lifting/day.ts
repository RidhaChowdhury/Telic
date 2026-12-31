import type { BodyOf } from '@/contracts/records';
import type { BodyPart } from '@/contracts/safety';

import { isBodyPart, loads } from '../coach/hurting';
import { fittedPlan, takenOut } from '../coach/situations';
import { addDays } from '../dates';
import type { WorkoutSession } from '../log';
import { HURTING_ASK_DAYS } from '../today/limits';
import type { DayKey } from '../types';
import { sessionPreview, type SessionPreview } from './programEdit';
import { rotationFrom, upNext, weekFrom, type WeekDay } from './programs';
import type { RoutineChange } from './summary';
import type { Exercise, ExercisePlan, LiftingSettings, Program, Routine } from './types';

/**
 * What Lift is about today: the workout of the day as it will be, and what is different from the plan and why. The plan
 * itself stays as it is. What changes it for a while (something hurts, sick, a trip, a short day) is decided in
 * src/domain/coach.
 */

type Planned = BodyOf<'planned'>;
type Situation = BodyOf<'situation'>;

export interface LiftLog {
  readonly program: Program | null;
  readonly routines: readonly Routine[];
  readonly sessions: readonly WorkoutSession[];
  /** Days of the plan. After the last one the program goes on by its own order. */
  readonly planned: readonly Planned[];
  readonly situations: readonly Situation[];
  readonly library: readonly Exercise[];
  readonly settings: LiftingSettings;
  readonly today: DayKey;
  /** "back" for a row. Null for a lift nobody knows the muscles of. */
  readonly groupOf: (exerciseId: string) => string | null;
}

/** Lifts that are not there for one reason, and the muscles nothing is left for. */
interface Missing {
  readonly out: readonly ExercisePlan[];
  readonly groups: readonly string[];
}

/** Why today's workout is not the one in the plan. */
export interface Changed {
  readonly hurts: (Missing & { readonly parts: readonly BodyPart[] }) | null;
  readonly trip:
    (Missing & { readonly hotel: boolean; readonly swapped: readonly { readonly from: string; readonly to: string }[] }) | null;
  readonly short: (Missing & { readonly minutes: number }) | null;
  /** The first week after being sick: fewer sets. */
  readonly back: boolean;
}

/** A workout as Start would build it now. */
export interface Ready {
  /** As the person saved it. Start works out the rest again by itself. */
  readonly routine: Routine;
  readonly lifts: readonly ExercisePlan[];
  readonly dayIndex: number | null;
  readonly preview: SessionPreview;
  readonly changed: Changed;
}

export interface LiftDay {
  /** False: there is no plan with days, or a block or a list that has nothing next. Then `kind` is `none` or `done`. */
  readonly planned: boolean;
  /**
   * `out`: it was a training day, and too little of the workout is left. `paused`: sick. `none`: nothing is planned.
   */
  readonly kind: 'training' | 'rest' | 'done' | 'out' | 'paused' | 'none';
  /** What Start does: today's workout, or on other days the one that is next. */
  readonly ready: Ready | null;
  /** The workout after today. Its day is null in a block, which goes by order and not by days. */
  readonly next: { readonly name: string; readonly day: DayKey | null } | null;
  /** What was taken from today's workout when nothing of it is left to start. */
  readonly out: { readonly name: string; readonly changed: Changed } | null;
  /** Finished today, the last one first. */
  readonly done: readonly WorkoutSession[];
  /** Null for a plan that has no days. */
  readonly week: readonly WeekDay[] | null;
}

/** Said to hurt, with the last day it counts. Until the person says otherwise it counts for a week, as in the coach's rules. */
export function hurting(situations: readonly Situation[], today: DayKey): { part: BodyPart; from: DayKey; last: DayKey }[] {
  return situations.flatMap((s) => {
    if (s.kind !== 'hurting') return [];
    const from = s.from > today ? today : s.from;
    const last = s.until ?? addDays(from, HURTING_ASK_DAYS - 1);
    return last < today ? [] : s.detail.filter(isBodyPart).map((part) => ({ part, from, last }));
  });
}

const goesOn = (s: Situation, today: DayKey) => (s.from <= today || s.kind === 'sick') && (s.until === null || today <= s.until);

const asPlanned = (routine: Routine, day: DayKey): Planned => ({
  id: `order-${day}`,
  day,
  order: 0,
  sportId: 'lift',
  routineId: routine.id,
  title: routine.name,
  minutes: null,
  effort: null,
  fixed: false,
  status: 'planned',
  offer: null,
});

interface Ahead {
  readonly planned: Planned;
  readonly routine: Routine;
  readonly dayIndex: number | null;
  readonly dated: boolean;
}

const DAYS_AHEAD = 14;

/** Today's lifting and what follows: the days of the plan, then the program's own order. */
function ahead({ program, routines, planned, today }: LiftLog): Ahead[] {
  const lifts = planned.filter((p) => p.sportId === 'lift' && routines.some((r) => r.id === p.routineId));
  const last = lifts.reduce((a, p) => (p.day > a ? p.day : a), '');
  const nextIndex = program ? upNext(program, routines, today)?.dayIndex : undefined;
  const indexOf = (id: string | null) => {
    if (!program || id === null) return null;
    if (nextIndex !== undefined && program.days[nextIndex] === id) return nextIndex;
    return program.days.includes(id) ? program.days.indexOf(id) : null;
  };
  const stored = lifts
    .filter((p) => p.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order)
    .map((p) => ({
      planned: p,
      routine: routines.find((r) => r.id === p.routineId)!,
      dayIndex: indexOf(p.routineId),
      dated: true,
    }));

  if (!program || program.kind === 'list') return stored;
  const start = program.lastDay !== null && program.lastDay >= today ? addDays(today, 1) : today;
  const dated = program.kind === 'rotation';
  const order = dated ? rotationFrom(program, routines, start, DAYS_AHEAD) : [upNext(program, routines, start)?.dayIndex ?? null];
  return [
    ...stored,
    ...order.flatMap((dayIndex, i): Ahead[] => {
      const day = addDays(start, i);
      const routine = dayIndex === null ? undefined : routines.find((r) => r.id === program.days[dayIndex]);
      return routine && day > last ? [{ planned: asPlanned(routine, day), routine, dayIndex, dated }] : [];
    }),
  ];
}

/** The lifts of a planned workout if it is done today, or null when too little of it is left. */
function liftsNow(p: Planned, log: LiftLog, situations = log.situations): readonly ExercisePlan[] | null {
  const today = { ...p, day: log.today, status: 'planned' as const };
  // Other sessions of today share the minutes of a short day.
  const others = log.planned.filter((x) => x.day === log.today && x.id !== p.id && x.routineId !== p.routineId);
  return fittedPlan({ ...log, situations, planned: [today, ...others] }).find((x) => x.id === p.id)?.lifts ?? null;
}

/** The lifts that are out because something hurts, and what it is. Null: none of them is. */
export function hurtIn(
  lifts: readonly ExercisePlan[],
  { situations, today, library }: LiftLog,
): { readonly parts: readonly BodyPart[]; readonly out: readonly ExercisePlan[] } | null {
  const out = takenOut(lifts, situations, today, library);
  if (out.length === 0) return null;
  const sore = [...new Set(hurting(situations, today).map((h) => h.part))];
  const parts = sore.filter((part) =>
    out.some((l) =>
      loads(
        part,
        l.exerciseId,
        library.find((e) => e.id === l.exerciseId),
      ),
    ),
  );
  return { parts, out };
}

function whatChanged(p: Planned, routine: Routine, log: LiftLog, lifts: readonly ExercisePlan[] | null): Changed {
  const { situations, today, groupOf } = log;
  const base = routine.exercises.filter((l) => (p.sets?.[l.key] ?? l.sets) > 0);
  const hurts = hurtIn(base, log);
  const hurt = hurts?.out ?? [];
  const minutes = situations.flatMap((s) => (s.kind === 'short-on-time' && s.from === today && s.minutes ? [s.minutes] : []));
  const untimed = minutes.length
    ? liftsNow(
        p,
        log,
        situations.filter((s) => s.kind !== 'short-on-time'),
      )
    : lifts;
  const trips = situations.filter((s) => s.kind === 'travel' && goesOn(s, today));

  const has = (list: readonly ExercisePlan[] | null, l: ExercisePlan) => !!list?.some((x) => x.key === l.key);
  // With nothing left, what is out for another reason is out because of that one.
  const kept = lifts ?? [];
  const byTrip = trips.length > 0 && untimed ? base.filter((l) => !hurt.includes(l) && !has(untimed, l)) : [];
  const byTime = minutes.length > 0 ? base.filter((l) => !hurt.includes(l) && has(untimed, l) && !has(lifts, l)) : [];

  const left = new Set(kept.map((l) => groupOf(l.exerciseId)));
  const groups = (out: readonly ExercisePlan[]) =>
    [...new Set(out.map((l) => groupOf(l.exerciseId)))].flatMap((g) => (g === null || left.has(g) ? [] : [g]));
  const swapped = (untimed ?? []).flatMap((l) => {
    const was = base.find((x) => x.key === l.key);
    return was && was.exerciseId !== l.exerciseId ? [{ from: was.name, to: l.name }] : [];
  });
  return {
    hurts: hurts && { ...hurts, groups: groups(hurt) },
    trip:
      byTrip.length || swapped.length
        ? { hotel: trips.every((s) => s.detail.includes('hotel')), swapped, out: byTrip, groups: groups(byTrip) }
        : null,
    short: byTime.length ? { minutes: Math.min(...minutes), out: byTime, groups: groups(byTime) } : null,
    back: (untimed ?? []).some((l) => l.sets < (p.sets?.[l.key] ?? base.find((x) => x.key === l.key)!.sets)),
  };
}

function readyNow({ planned: p, routine, dayIndex }: Ahead, log: LiftLog): Ready | null {
  const lifts = liftsNow(p, log);
  if (!lifts?.length) return null;
  return {
    routine,
    lifts,
    dayIndex,
    preview: sessionPreview({ ...routine, exercises: lifts }, log.program, log.settings),
    changed: whatChanged(p, routine, log, lifts),
  };
}

export function liftDay(log: LiftLog): LiftDay {
  const { sessions, situations, today } = log;
  const all = ahead(log);
  const done = sessions
    .filter((s) => s.kind === 'lift' && s.endedAt !== null && s.day === today)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const isDone = (a: Ahead) => a.planned.status !== 'planned' || done.some((s) => s.program?.routineId === a.routine.id);
  const due = all.find((a) => a.planned.day === today && !isDone(a)) ?? null;

  const others = log.planned.filter((p) => p.day >= today && !all.some((a) => a.planned === p));
  const there = new Set(fittedPlan({ ...log, planned: [...all.map((a) => a.planned), ...others] }).map((p) => p.id));
  const later = all.find((a) => a.planned.day > today && a.planned.status === 'planned' && there.has(a.planned.id)) ?? null;
  const next = later && { name: later.routine.name, day: later.dated ? later.planned.day : null };

  const labels = new Map(
    all.flatMap((a) =>
      a.dated && a.planned.status === 'planned' && there.has(a.planned.id) ? [[a.planned.day, a.routine.name]] : [],
    ),
  );
  const finished = sessions.filter((s) => s.kind === 'lift' && s.endedAt !== null).map((s) => ({ day: s.day, title: s.title }));
  const week = all.some((a) => a.dated) ? weekFrom(labels, finished, today) : null;

  const day = { planned: all.length > 0, next, out: null, done, week };
  const paused = situations.some((s) => s.kind === 'sick' && goesOn(s, today));
  const now = due && readyNow(due, log);
  if (now) return { ...day, kind: 'training', ready: now, next: null };
  const ready = later && readyNow(later, log);
  if (done.length > 0) return { ...day, kind: 'done', ready };
  if (paused) return { ...day, kind: 'paused', ready: null };
  if (due) {
    const { planned: p, routine } = due;
    return { ...day, kind: 'out', ready, out: { name: routine.name, changed: whatChanged(p, routine, log, null) } };
  }
  return { ...day, kind: all.length > 0 ? 'rest' : 'none', ready };
}

/**
 * The routine with the lifts it has today, for any Start. Whoever starts one with too little left still gets a workout, and
 * never with a lift that is out because something hurts.
 */
export function routineToday(routine: Routine, log: LiftLog): Routine {
  const p =
    log.planned.find((x) => x.day === log.today && x.routineId === routine.id && x.status === 'planned') ??
    asPlanned(routine, log.today);
  const lifts = liftsNow(p, log);
  if (lifts?.length) return { ...routine, exercises: lifts };
  const hurt = hurtIn(routine.exercises, log);
  return hurt ? { ...routine, exercises: routine.exercises.filter((l) => !hurt.out.includes(l)) } : routine;
}

/**
 * The routine as it was on the day of this workout, to tell what the person changed while lifting. What the day itself took
 * out, swapped or made shorter was no choice of theirs, so nobody is asked to keep it.
 */
export function routineThen(routine: Routine, session: WorkoutSession, log: LiftLog): Routine {
  const then = routineToday(routine, { ...log, today: session.day }).exercises;
  const did = (l: ExercisePlan) => session.exercises.some((e) => e.plan?.key === l.key && e.exerciseId === l.exerciseId);
  return {
    ...routine,
    exercises: routine.exercises.flatMap((l) => {
      if (did(l)) return [l];
      const now = then.find((x) => x.key === l.key);
      return now ? [now.exerciseId === l.exerciseId ? l : now] : [];
    }),
  };
}

/** Changes that can be kept in the routine: not those to a lift that only stood in for one of its own. */
export const keepable = (changes: readonly RoutineChange[], routine: Routine, then: Routine): RoutineChange[] =>
  changes.filter((c) => {
    if (c.kind === 'added') return true;
    const own = routine.exercises.find((l) => l.key === c.key);
    return own?.exerciseId === then.exercises.find((l) => l.key === c.key)?.exerciseId;
  });
