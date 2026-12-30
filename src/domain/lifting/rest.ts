import type { LiftSet, RestTimer, WorkoutSession } from '../log';
import { afterSession } from './programs';
import { firstOpen, keepLifted, nextSet, restAfter, type SetRef } from './session';
import type { LiftingSettings, Program, Routine } from './types';

const iso = (ms: number) => new Date(ms).toISOString();

/** Whole seconds left on the rest, from the clock. 0 when not resting or already over. */
export function restLeft(rest: RestTimer | null | undefined, nowMs: number): number {
  return rest ? Math.max(0, Math.ceil((Date.parse(rest.endsAt) - nowMs) / 1000)) : 0;
}

/** Length of the rest, for the "2:12 of 3:00" line. Grows and shrinks with -15 and +15. */
export const restTotal = (rest: RestTimer) => Math.round((Date.parse(rest.endsAt) - Date.parse(rest.startedAt)) / 1000);

export const stopRest = (s: WorkoutSession): WorkoutSession => (s.rest ? { ...s, rest: null } : s);

/** A rest that starts now, after this set. */
export const restFrom = (after: SetRef, sec: number, nowMs: number): RestTimer => ({
  startedAt: iso(nowMs),
  endsAt: iso(nowMs + sec * 1000),
  afterExercise: after.exercise,
  afterSet: after.set,
});

/** -15 or +15. Taking away more than is left ends the rest. */
export function shiftRest(s: WorkoutSession, deltaSec: number, nowMs: number): WorkoutSession {
  if (!s.rest) return s;
  const endsAt = Date.parse(s.rest.endsAt) + deltaSec * 1000;
  return endsAt <= nowMs ? stopRest(s) : { ...s, rest: { ...s.rest, endsAt: iso(endsAt) } };
}

const withSet = (s: WorkoutSession, at: SetRef, patch: Partial<LiftSet>): WorkoutSession => ({
  ...s,
  exercises: s.exercises.map((e, i) =>
    i === at.exercise ? { ...e, sets: e.sets.map((x, j) => (j === at.set ? { ...x, ...patch } : x)) } : e,
  ),
});

/**
 * Done: marks the set and starts its rest. No rest in the middle of a superset round or after the last set.
 * The first Done on a drop set only moves on to its second part.
 */
export function finishSet(s: WorkoutSession, at: SetRef, settings: LiftingSettings, nowMs: number): WorkoutSession {
  const set = s.exercises[at.exercise]?.sets[at.set];
  if (!set) return s;
  if (set.style === 'drop' && set.drop && !set.dropping)
    return { ...withSet(s, at, { dropping: true }), rest: null, lastSet: at, upNext: null };
  const { dropping: _dropping, reopened: _reopened, ...finished } = { ...set, done: true };
  const next: WorkoutSession = {
    ...s,
    exercises: s.exercises.map((e, i) => {
      if (i !== at.exercise) return e;
      const { later: _later, ...rest } = e;
      return { ...rest, sets: e.sets.map((x, j) => (j === at.set ? finished : x)) };
    }),
    upNext: null,
  };
  const sec = restAfter(next.exercises, at, settings);
  return {
    ...next,
    lastSet: at,
    rest: sec > 0 ? restFrom(at, sec, nowMs) : null,
  };
}

/**
 * Done was tapped while the panel showed this part of a set: the second part of
 * a drop set, or the set itself. Null when it has no reps yet. A second quick
 * tap meant for the first part never logs the drop.
 */
export function tapDone(
  s: WorkoutSession,
  at: SetRef,
  part: 'set' | 'drop',
  settings: LiftingSettings,
  nowMs: number,
): WorkoutSession | null {
  const set = s.exercises[at.exercise]?.sets[at.set];
  if (!set || set.done || part !== (set.dropping && set.drop ? 'drop' : 'set')) return s;
  if ((part === 'drop' ? set.drop! : set).reps === null) return null;
  return finishSet(s, at, settings, nowMs);
}

/**
 * Tapping a finished set opens it again and makes it the current one, to change
 * it. The set remembers that it was
 * lifted, so leaving it open does not lose it.
 */
export function reopenSet(s: WorkoutSession, at: SetRef): WorkoutSession {
  const set = s.exercises[at.exercise]?.sets[at.set];
  if (!set) return s;
  return makeCurrent(s, at, { ...set, done: false, reopened: set.drop ? 'drop' : 'set' });
}

/** Puts an open set in place of this one and goes to it: the rest stops, and a skipped lift is wanted after all. */
function makeCurrent(s: WorkoutSession, at: SetRef, set: LiftSet): WorkoutSession {
  const exercises = s.exercises.map((e, i) => {
    if (i !== at.exercise) return e;
    const { skipped: _skipped, ...wanted } = e;
    return { ...wanted, sets: e.sets.map((x, j) => (j === at.set ? set : x)) };
  });
  return { ...stopRest(s), exercises, lastSet: at, upNext: null };
}

/**
 * Takes the last Done on a set back, for one tapped by mistake: it is not done,
 * with the same weight and reps, and it is the current one again. A drop set
 * steps back one part. A set that was opened again leaves the log.
 */
export function undoDone(s: WorkoutSession, at: SetRef): WorkoutSession {
  const set = s.exercises[at.exercise]?.sets[at.set];
  if (!set || !(set.done || set.dropping || set.reopened)) return s;
  const { dropping, reopened, ...bare } = set;
  // The effort was about the set that was logged.
  if (set.done) return makeCurrent(s, at, { ...bare, done: false, rir: null, ...(set.drop ? { dropping: true } : {}) });
  return makeCurrent(s, at, dropping && reopened ? { ...bare, reopened } : bare);
}

/**
 * The set to do now, for every part of the app: one just opened again, a lift the user chose to do next,
 * the one after the set being rested from, else the first open one.
 */
export function currentSet(s: WorkoutSession): SetRef | null {
  if (s.lastSet && s.exercises[s.lastSet.exercise]?.sets[s.lastSet.set]?.done === false) return s.lastSet;
  const chosen = s.upNext ? s.exercises.findIndex((e) => e.plan?.key === s.upNext) : -1;
  if (chosen >= 0 && firstOpen(s.exercises[chosen]!) >= 0) return { exercise: chosen, set: firstOpen(s.exercises[chosen]!) };
  return nextSet(s.exercises, s.rest ? { exercise: s.rest.afterExercise, set: s.rest.afterSet } : lastDone(s));
}

/** With no rest running, stay with the exercise most recently worked on. */
function lastDone(s: WorkoutSession): SetRef | null {
  if (s.lastSet) {
    const e = s.exercises[s.lastSet.exercise];
    if (e?.sets[s.lastSet.set]?.done) return s.lastSet;
  }
  return null;
}

/** Ends the session and moves its program on. Sets left undone stay, so a cut-short workout never earns a jump. A set left half way is saved as far as it was lifted. */
export function finishSession(
  s: WorkoutSession,
  programs: readonly Program[],
  routines: readonly Routine[],
  nowMs: number,
): { session: WorkoutSession; program: Program | null } {
  const from = s.program;
  const program = (from && programs.find((p) => p.id === from.programId)) ?? null;
  // Days move when a routine is deleted while its workout is open, so check the day still is this routine.
  const dayIndex =
    !program || !from
      ? -1
      : program.days[from.dayIndex ?? -1] === from.routineId
        ? from.dayIndex!
        : program.days.indexOf(from.routineId);
  const exercises = s.exercises.map((e) => ({ ...e, sets: e.sets.map(keepLifted) }));
  const trained = exercises.some((e) => e.sets.some((x) => x.done && x.kind !== 'warmup'));
  return {
    session: { ...s, exercises, rest: null, upNext: null, endedAt: iso(nowMs) },
    program:
      program && trained && from && from.dayIndex !== null && dayIndex >= 0
        ? afterSession(program, routines, dayIndex, s.day)
        : null,
  };
}
