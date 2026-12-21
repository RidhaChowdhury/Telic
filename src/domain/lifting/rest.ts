import type { LiftSet, RestTimer, WorkoutSession } from '../log';
import { afterSession } from './programs';
import { nextSet, restAfter, type SetRef } from './session';
import type { LiftingSettings, Program, Routine } from './types';

const iso = (ms: number) => new Date(ms).toISOString();

/** Whole seconds left on the rest, from the clock. 0 when not resting or already over. */
export function restLeft(rest: RestTimer | null | undefined, nowMs: number): number {
  return rest ? Math.max(0, Math.ceil((Date.parse(rest.endsAt) - nowMs) / 1000)) : 0;
}

/** Length of the rest, for the "2:12 of 3:00" line. Grows and shrinks with -15 and +15. */
export const restTotal = (rest: RestTimer) => Math.round((Date.parse(rest.endsAt) - Date.parse(rest.startedAt)) / 1000);

export const stopRest = (s: WorkoutSession): WorkoutSession => (s.rest ? { ...s, rest: null } : s);

/** -15 or +15. Taking away more than is left ends the rest. */
export function shiftRest(s: WorkoutSession, deltaSec: number, nowMs: number): WorkoutSession {
  if (!s.rest) return s;
  const endsAt = Date.parse(s.rest.endsAt) + deltaSec * 1000;
  return endsAt <= nowMs ? stopRest(s) : { ...s, rest: { ...s.rest, endsAt: iso(endsAt) } };
}

const withSet = (s: WorkoutSession, at: SetRef, patch: Partial<LiftSet>): WorkoutSession => ({
  ...s,
  exercises: s.exercises.map((e, i) => (i === at.exercise ? { ...e, sets: e.sets.map((x, j) => (j === at.set ? { ...x, ...patch } : x)) } : e)),
});

/** Done: marks the set and starts its rest. No rest in the middle of a superset round or after the last set. */
export function finishSet(s: WorkoutSession, at: SetRef, settings: LiftingSettings, nowMs: number): WorkoutSession {
  const next = withSet(s, at, { done: true });
  const sec = restAfter(next.exercises, at, settings);
  return {
    ...next,
    lastSet: at,
    rest: sec > 0 ? { startedAt: iso(nowMs), endsAt: iso(nowMs + sec * 1000), afterExercise: at.exercise, afterSet: at.set } : null,
  };
}

/** Tapping a finished set opens it again and makes it the current one. The rest stops. */
export const reopenSet = (s: WorkoutSession, at: SetRef): WorkoutSession => ({ ...stopRest(withSet(s, at, { done: false })), lastSet: at });

/** The set to show as current: one just opened again, the one after the set being rested from, else the first open one. */
export function currentSet(s: WorkoutSession): SetRef | null {
  if (s.lastSet && s.exercises[s.lastSet.exercise]?.sets[s.lastSet.set]?.done === false) return s.lastSet;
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

/** Ends the session and moves its program on. Sets left undone stay, so a cut-short workout never earns a jump. */
export function finishSession(
  s: WorkoutSession,
  programs: readonly Program[],
  routines: readonly Routine[],
  nowMs: number,
): { session: WorkoutSession; program: Program | null } {
  const from = s.program;
  const program = (from && programs.find((p) => p.id === from.programId)) ?? null;
  // Days move when a routine is deleted while its workout is open, so check the day still is this routine.
  const dayIndex = !program || !from ? -1 : program.days[from.dayIndex ?? -1] === from.routineId ? from.dayIndex! : program.days.indexOf(from.routineId);
  const trained = s.exercises.some((e) => e.sets.some((x) => x.done && x.kind !== 'warmup'));
  return {
    session: { ...s, rest: null, endedAt: iso(nowMs) },
    program: program && trained && from && from.dayIndex !== null && dayIndex >= 0 ? afterSession(program, routines, dayIndex, s.day) : null,
  };
}
