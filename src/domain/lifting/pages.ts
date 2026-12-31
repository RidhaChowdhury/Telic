import type { LiftExercise, WorkoutSession } from '../log';
import { remember, removeExercise, units } from './edit';
import { workSets } from './progression';
import { currentSet, restFrom, stopRest } from './rest';
import { firstOpen, keepLifted, linkedWith, nextSet, restAfter, sameExercise, wasLifted, type SetRef } from './session';
import type { LiftingSettings } from './types';

/**
 * One screen per lift: which one shows, what its bottom panel is for, and the
 * ways a lift is put off, skipped, removed and brought back. Pure, and always
 * in agreement with `currentSet`, which the Lock Screen and the rest alert use.
 */

/** Names a lift while the order changes. */
export const liftKey = (e: LiftExercise): string => e.plan?.key ?? e.name;

const indexOfKey = (s: WorkoutSession, key: string | null | undefined) =>
  key ? s.exercises.findIndex((e) => liftKey(e) === key) : -1;

/** Nothing left to do on this lift, or it is skipped. */
export const isOpen = (e: LiftExercise): boolean => firstOpen(e) >= 0;

/** The set to do on one lift: one just opened again, else its first open one. Null when there is none. */
export function setToDo(s: WorkoutSession, exercise: number): SetRef | null {
  const e = s.exercises[exercise];
  if (!e || e.skipped) return null;
  if (s.lastSet?.exercise === exercise && e.sets[s.lastSet.set]?.done === false) return s.lastSet;
  const set = firstOpen(e);
  return set < 0 ? null : { exercise, set };
}

/**
 * The lift on screen. `browsed` is the key of a lift the user is looking at.
 * Without one: the lift being rested from until its rest is over, then
 * whatever is next. A superset shows its next lift during the rest already.
 */
export function shownLift(s: WorkoutSession, browsed: string | null = null): number {
  const looking = indexOfKey(s, browsed);
  if (looking >= 0) return looking;
  const now = currentSet(s);
  if (s.rest) {
    const chosen = now !== null && s.exercises[now.exercise]!.plan?.key === s.upNext;
    if (now && (chosen || linkedWith(s.exercises, s.rest.afterExercise).includes(now.exercise))) return now.exercise;
    return s.rest.afterExercise;
  }
  return now?.exercise ?? s.lastSet?.exercise ?? Math.max(0, s.exercises.length - 1);
}

/** Whether to keep showing a lift the user went to look at, once the rest is over: only while it has sets left, and not when a Done elsewhere was undone. */
export function staysAfterRest(s: WorkoutSession, browsed: string | null): boolean {
  const i = indexOfKey(s, browsed);
  const held = s.lastSet && s.exercises[s.lastSet.exercise]?.sets[s.lastSet.set]?.done === false;
  if (held && s.lastSet!.exercise !== i) return false;
  return i >= 0 && isOpen(s.exercises[i]!);
}

/** The sets logged in the same round as this one, itself included: one, or one per lift of a superset. Empty for a warm-up. */
export function roundOf(s: WorkoutSession, at: SetRef): SetRef[] {
  const work = (e: LiftExercise) => e.sets.flatMap((x, j) => (x.kind === 'warmup' ? [] : [j]));
  const e = s.exercises[at.exercise];
  const round = e ? work(e).indexOf(at.set) : -1;
  if (round < 0) return [];
  return linkedWith(s.exercises, at.exercise).flatMap((k) => {
    const set = work(s.exercises[k]!)[round];
    return set !== undefined && s.exercises[k]!.sets[set]!.done ? [{ exercise: k, set }] : [];
  });
}

/** What the bottom panel is for right now. */
export type PanelState =
  /** The workout has no lifts. */
  | { readonly kind: 'empty' }
  /** A set to do. */
  | { readonly kind: 'set'; readonly at: SetRef }
  /** Resting after `after`. `logged` asks for effort. `next` is what the button starts. */
  | { readonly kind: 'rest'; readonly after: SetRef; readonly logged: readonly SetRef[]; readonly next: SetRef | null }
  /** This lift is skipped today. */
  | { readonly kind: 'skipped'; readonly next: SetRef | null }
  /** This lift is finished and nothing is resting. No `next` = the whole workout is done. */
  | { readonly kind: 'done'; readonly logged: readonly SetRef[]; readonly next: SetRef | null };

export function panelFor(s: WorkoutSession, shown: number): PanelState {
  const e = s.exercises[shown];
  if (!e) return { kind: 'empty' };
  const here = setToDo(s, shown);
  if (s.rest) {
    const after = { exercise: s.rest.afterExercise, set: s.rest.afterSet };
    return { kind: 'rest', after, logged: roundOf(s, after), next: here ?? currentSet(s) };
  }
  if (here) return { kind: 'set', at: here };
  if (e.skipped) return { kind: 'skipped', next: currentSet(s) };
  const last = s.lastSet && linkedWith(s.exercises, s.lastSet.exercise).includes(shown) ? roundOf(s, s.lastSet) : [];
  return { kind: 'done', logged: last, next: currentSet(s) };
}

/**
 * Work sets done and planned, without lifts skipped today. A skipped lift still counts the sets that were done. A set
 * that is half way, or was opened again, was lifted and will be saved, so it counts as done here. It is still something
 * to do: see `liftsLeft`.
 */
export function setsDone(s: WorkoutSession): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const e of s.exercises) {
    const work = workSets(e.sets);
    const n = work.filter(wasLifted).length;
    done += n;
    total += e.skipped ? n : work.length;
  }
  return { done, total };
}

/** Work sets that finishing now would save: the same number as in the header. */
export const setsKept = (s: WorkoutSession): number => setsDone(s).done;

/** Lifts with work left, for "Finish early?". */
export function liftsLeft(s: WorkoutSession): { exercise: number; left: number }[] {
  return s.exercises.flatMap((e, exercise) => {
    const left = e.skipped ? 0 : workSets(e.sets).filter((x) => !x.done).length;
    return left > 0 ? [{ exercise, left }] : [];
  });
}

/** Makes a lift the next one. A set opened again elsewhere no longer holds the screen. */
function choose(s: WorkoutSession, exercise: number): WorkoutSession {
  const held = s.lastSet && s.exercises[s.lastSet.exercise]?.sets[s.lastSet.set]?.done === false;
  return { ...s, upNext: s.exercises[exercise]?.plan?.key ?? null, lastSet: held ? null : s.lastSet };
}

/** Ends the rest and starts this lift: the panel's "Start set 1" on a lift other than the one that was due. */
export const startLift = (s: WorkoutSession, exercise: number): WorkoutSession => choose(stopRest(s), exercise);

const change = (s: WorkoutSession, at: readonly number[], edit: (e: LiftExercise) => LiftExercise): WorkoutSession => ({
  ...s,
  exercises: s.exercises.map((e, i) => (at.includes(i) ? edit(e) : e)),
});

/** The lift to do while this one's machine is taken: the next one with sets left outside its superset. Null when there is none. */
export function insteadOf(s: WorkoutSession, exercise: number): number | null {
  const own = linkedWith(s.exercises, exercise);
  for (let n = 1; n < s.exercises.length; n++) {
    const k = (exercise + n) % s.exercises.length;
    if (!own.includes(k) && isOpen(s.exercises[k]!)) return linkedWith(s.exercises, k).find((m) => isOpen(s.exercises[m]!))!;
  }
  return null;
}

/** "Do Pull-Up now": this lift, with its superset, comes back right after that one is finished. */
export function doLater(s: WorkoutSession, exercise: number): WorkoutSession {
  const instead = insteadOf(s, exercise);
  if (instead === null) return s;
  const own = linkedWith(s.exercises, exercise).filter((k) => isOpen(s.exercises[k]!));
  // The one done instead may itself have been put off: it is being done now.
  const cleared = change(s, linkedWith(s.exercises, instead), ({ later: _later, ...e }) => e);
  return choose(
    change(cleared, own, (e) => ({ ...e, later: true })),
    instead,
  );
}

/** Skips a lift today and moves on. What was lifted is done; its other sets stay in the workout, undone. */
export function skipLift(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  const out = change(s, [exercise], ({ later: _later, ...e }) => ({ ...e, sets: e.sets.map(keepLifted), skipped: true }));
  const next = nextSet(out.exercises, { exercise, set: 0 });
  return next ? choose(out, next.exercise) : { ...choose(out, exercise), upNext: null };
}

/** A skipped lift is wanted after all: it is next. */
export function bringBack(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]?.skipped) return s;
  return choose(
    change(s, [exercise], ({ skipped: _skipped, ...e }) => e),
    exercise,
  );
}

// ----- removing and putting back -------------------------------------------

/** The rest, the set done last and the lift chosen next, by lift key, so sorting in between does not matter. */
interface Moment {
  readonly rest: { readonly startedAt: string; readonly endsAt: string; readonly key: string; readonly set: number } | null;
  readonly last: { readonly key: string; readonly set: number } | null;
  readonly upNext: string | null;
}

/**
 * A lift taken out, and all it takes to put it back later. Plain data on its
 * own, not a copy of the workout, so a workout could keep a list of them.
 */
export interface RemovedLift {
  readonly lift: LiftExercise;
  /** Where it was, and the lifts beside it. */
  readonly index: number;
  readonly before: string | null;
  readonly after: string | null;
  /** The rest of its superset. */
  readonly mates: readonly string[];
  readonly was: Moment;
  readonly left: Moment;
}

function momentOf(s: WorkoutSession): Moment {
  const key = (i: number) => liftKey(s.exercises[i]!);
  return {
    rest: s.rest
      ? { startedAt: s.rest.startedAt, endsAt: s.rest.endsAt, key: key(s.rest.afterExercise), set: s.rest.afterSet }
      : null,
    last: s.lastSet ? { key: key(s.lastSet.exercise), set: s.lastSet.set } : null,
    upNext: s.upNext ?? null,
  };
}

function backTo(s: WorkoutSession, m: Moment, nowMs: number): WorkoutSession {
  const running = m.rest && Date.parse(m.rest.endsAt) > nowMs ? m.rest : null;
  return {
    ...s,
    rest: running
      ? { startedAt: running.startedAt, endsAt: running.endsAt, afterExercise: indexOfKey(s, running.key), afterSet: running.set }
      : null,
    lastSet: m.last ? { exercise: indexOfKey(s, m.last.key), set: m.last.set } : null,
    upNext: m.upNext,
  };
}

/** A rest after a superset round belongs to all its lifts: hand it to another one that had a set in that round. */
function handOverRest(s: WorkoutSession, exercise: number): WorkoutSession {
  if (s.rest?.afterExercise !== exercise) return s;
  const other = roundOf(s, { exercise, set: s.rest.afterSet })
    .filter((r) => r.exercise !== exercise)
    .at(-1);
  if (!other) return s;
  return { ...s, rest: { ...s.rest, afterExercise: other.exercise, afterSet: other.set }, lastSet: other };
}

/**
 * Removes one lift with everything logged on it. Its superset partner becomes a
 * normal lift. A rest that came from it alone ends; one it shared with its
 * partner goes on, and one its partner was still waiting for starts. If it was
 * the lift being done, the lift after it is next, or the one before it if it
 * was the last.
 */
export function removeLift(
  s: WorkoutSession,
  exercise: number,
  settings: LiftingSettings,
  nowMs: number,
): { session: WorkoutSession; removed: RemovedLift | null } {
  const lift = s.exercises[exercise];
  if (!lift) return { session: s, removed: null };
  const wasCurrent = shownLift(s) === exercise;
  const mates = linkedWith(s.exercises, exercise).filter((k) => k !== exercise);
  // Its partner did its set and had no rest yet. After a whole round the rest has been, even if it is over by now.
  const midRound =
    !s.rest &&
    s.lastSet &&
    mates.includes(s.lastSet.exercise) &&
    s.exercises[s.lastSet.exercise]!.sets[s.lastSet.set]?.done &&
    restAfter(s.exercises, s.lastSet, settings) === 0;

  let session = removeExercise(handOverRest(s, exercise), exercise);
  if (midRound && session.lastSet) {
    const sec = restAfter(session.exercises, session.lastSet, settings);
    if (sec > 0) session = { ...session, rest: restFrom(session.lastSet, sec, nowMs) };
  }
  const next = session.exercises[Math.min(exercise, session.exercises.length - 1)];
  if (wasCurrent && !session.rest && next && isOpen(next)) session = choose(session, session.exercises.indexOf(next));

  const key = (k: number) => (s.exercises[k] ? liftKey(s.exercises[k]!) : null);
  return {
    session,
    removed: {
      lift,
      index: exercise,
      before: key(exercise - 1),
      after: key(exercise + 1),
      mates: mates.map((k) => key(k)!),
      was: momentOf(s),
      left: momentOf(session),
    },
  };
}

/** The lift to show after the one at `exercise` was removed: the one that took its place, or the one before it. */
export const shownAfterRemoval = (s: WorkoutSession, exercise: number): string | null => {
  const e = s.exercises[Math.min(exercise, s.exercises.length - 1)];
  return e ? liftKey(e) : null;
};

/**
 * Puts a removed lift back beside its old neighbours, with its sets and note,
 * and in its superset again if the others are still free. If nothing was logged
 * or rested since, the rest and the lift being done are as they were too; a
 * rest that would be over by now is not started again.
 */
export function restoreLift(s: WorkoutSession, removed: RemovedLift, nowMs: number): WorkoutSession {
  const { lift, was, left } = removed;
  if (indexOfKey(s, liftKey(lift)) >= 0) return s;
  const group = lift.plan?.superset ?? null;
  // Free, or still in this very superset: a lift that joined another one since is left alone.
  const free = removed.mates
    .map((k) => indexOfKey(s, k))
    .filter((k) => k >= 0 && [null, group].includes(s.exercises[k]!.plan?.superset ?? null));
  const before = indexOfKey(s, removed.before);
  const after = indexOfKey(s, removed.after);

  let place: number;
  if (free.includes(before)) place = before + 1;
  else if (free.includes(after)) place = after;
  else if (free.length) place = free[0]!;
  else {
    place = before >= 0 ? before + 1 : after >= 0 ? after : Math.min(removed.index, s.exercises.length);
    // Never in the middle of someone else's superset.
    const unit = units(s.exercises).find((u) => u[0]! < place && place <= u.at(-1)!);
    if (unit) place = unit.at(-1)! + 1;
  }

  const back: LiftExercise = lift.plan ? { ...lift, plan: { ...lift.plan, superset: free.length ? group : null } } : lift;
  const joined = s.exercises.map((e, i) => (e.plan && free.includes(i) ? { ...e, plan: { ...e.plan, superset: group } } : e));
  const out: WorkoutSession = {
    ...s,
    exercises: [...joined.slice(0, place), back, ...joined.slice(place)],
    ...remember(s, (p) => (p.exercise >= place ? { ...p, exercise: p.exercise + 1 } : p)),
  };
  return JSON.stringify(momentOf(s)) === JSON.stringify(left) ? backTo(out, was, nowMs) : out;
}

// ----- notes ----------------------------------------------------------------

/** The newest note on a lift from an earlier workout. One that was cleared since says nothing. */
export function lastNote(sessions: readonly WorkoutSession[], ref: LiftExercise, excludeId?: string): string | null {
  const newest = sessions
    .filter((s) => s.kind === 'lift' && s.endedAt !== null && s.id !== excludeId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const s of newest) {
    const note = s.exercises.find((e) => e.note !== undefined && sameExercise(e, ref))?.note;
    if (note !== undefined) return note || null;
  }
  return null;
}
