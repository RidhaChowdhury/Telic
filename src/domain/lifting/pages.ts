import type { LiftExercise, WorkoutSession } from '../log';
import { remember, removeExercise, units } from './edit';
import { workSets } from './progression';
import { currentSet, stopRest } from './rest';
import { firstOpen, linkedWith, nextSet, sameExercise, type SetRef } from './session';

/**
 * One screen per lift: which one shows, what its bottom panel is for, and the
 * ways a lift is put off, skipped, removed and brought back. Pure, and always
 * in agreement with `currentSet`, which the Lock Screen and the rest alert use.
 */

/** Names a lift while the order changes. */
export const liftKey = (e: LiftExercise): string => e.plan?.key ?? e.name;

const indexOfKey = (s: WorkoutSession, key: string | null | undefined) => (key ? s.exercises.findIndex((e) => liftKey(e) === key) : -1);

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

/** Whether to keep showing a lift the user went to look at, once the rest is over: only while it has sets left. */
export function staysAfterRest(s: WorkoutSession, browsed: string | null): boolean {
  const i = indexOfKey(s, browsed);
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

/** Work sets done and planned, without lifts skipped today. A skipped lift still counts the sets that were done. */
export function setsDone(s: WorkoutSession): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const e of s.exercises) {
    const work = workSets(e.sets);
    const n = work.filter((x) => x.done).length;
    done += n;
    total += e.skipped ? n : work.length;
  }
  return { done, total };
}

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
  return choose(change(cleared, own, (e) => ({ ...e, later: true })), instead);
}

/** Skips a lift today and moves on. Its sets stay in the workout, undone. */
export function skipLift(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]) return s;
  const out = change(s, [exercise], ({ later: _later, ...e }) => ({ ...e, skipped: true }));
  const next = nextSet(out.exercises, { exercise, set: 0 });
  return next ? choose(out, next.exercise) : { ...choose(out, exercise), upNext: null };
}

/** A skipped lift is wanted after all: it is next. */
export function bringBack(s: WorkoutSession, exercise: number): WorkoutSession {
  if (!s.exercises[exercise]?.skipped) return s;
  return choose(change(s, [exercise], ({ skipped: _skipped, ...e }) => e), exercise);
}

// ----- removing and putting back -------------------------------------------

/** What Undo needs. Kept on screen only, never saved. */
export interface RemovedLift {
  readonly before: WorkoutSession;
  readonly after: WorkoutSession;
  readonly exercise: number;
}

/** A rest after a superset round belongs to all its lifts: hand it to another one that had a set in that round. */
function handOverRest(s: WorkoutSession, exercise: number): WorkoutSession {
  if (s.rest?.afterExercise !== exercise) return s;
  const other = roundOf(s, { exercise, set: s.rest.afterSet }).filter((r) => r.exercise !== exercise).at(-1);
  if (!other) return s;
  return { ...s, rest: { ...s.rest, afterExercise: other.exercise, afterSet: other.set }, lastSet: other };
}

/**
 * Removes one lift with everything logged on it. Its superset partner becomes a
 * normal lift. A rest that came from it alone ends; one it shared with its
 * partner goes on. If it was the lift being done, its partner is next, else the
 * lift that takes its place.
 */
export function removeLift(s: WorkoutSession, exercise: number): { session: WorkoutSession; removed: RemovedLift | null } {
  if (!s.exercises[exercise]) return { session: s, removed: null };
  const wasCurrent = shownLift(s) === exercise;
  const partners = linkedWith(s.exercises, exercise).filter((k) => k !== exercise);
  let session = removeExercise(handOverRest(s, exercise), exercise);
  if (wasCurrent && !session.rest && session.exercises.length > 0) {
    const shift = (k: number) => (k > exercise ? k - 1 : k);
    const partner = partners.map(shift).find((k) => isOpen(session.exercises[k]!));
    const n = session.exercises.length;
    const next = partner ?? Array.from({ length: n }, (_, i) => (exercise + i) % n).find((k) => isOpen(session.exercises[k]!));
    if (next !== undefined) session = choose(session, next);
  }
  return { session, removed: { before: s, after: session, exercise } };
}

/**
 * Puts a removed lift back. When nothing changed since, everything is as it was.
 * When something did, the lift goes back next to its old neighbours with its
 * sets and note, and joins its superset again if the others are still free.
 * A rest that would be over by now is not started again.
 */
export function restoreLift(s: WorkoutSession, removed: RemovedLift, nowMs: number): WorkoutSession {
  const { before, exercise } = removed;
  const running = before.rest && Date.parse(before.rest.endsAt) > nowMs ? before.rest : null;
  if (s === removed.after) return { ...before, rest: running };

  const lift = before.exercises[exercise]!;
  if (indexOfKey(s, liftKey(lift)) >= 0) return s;
  const group = lift.plan?.superset ?? null;
  const at = (k: number) => (before.exercises[k] ? indexOfKey(s, liftKey(before.exercises[k]!)) : -1);
  const mates = group === null ? [] : linkedWith(before.exercises, exercise).filter((k) => k !== exercise);
  // Free, or still in this very superset: a lift that joined another one since is left alone.
  const free = mates.filter((k) => at(k) >= 0 && [null, group].includes(s.exercises[at(k)]!.plan?.superset ?? null));
  const mateBefore = free.filter((k) => k < exercise).at(-1);
  const mateAfter = free.find((k) => k > exercise);

  let place: number;
  if (mateBefore !== undefined) place = at(mateBefore) + 1;
  else if (mateAfter !== undefined) place = at(mateAfter);
  else {
    const left = at(exercise - 1);
    const right = at(exercise + 1);
    place = left >= 0 ? left + 1 : right >= 0 ? right : Math.min(exercise, s.exercises.length);
    // Never in the middle of someone else's superset.
    const unit = units(s.exercises).find((u) => u[0]! < place && place <= u.at(-1)!);
    if (unit) place = unit.at(-1)! + 1;
  }

  const joins = free.length > 0;
  const back: LiftExercise = lift.plan ? { ...lift, plan: { ...lift.plan, superset: joins ? group : null } } : lift;
  const joined = s.exercises.map((e, i) => (e.plan && free.some((k) => at(k) === i) ? { ...e, plan: { ...e.plan, superset: group } } : e));
  const moved = remember(s, (p) => (p.exercise >= place ? { ...p, exercise: p.exercise + 1 } : p));
  // Its rest and last set come back only if no other set was logged in between.
  const idle = !s.rest && !s.lastSet;
  return {
    ...s,
    exercises: [...joined.slice(0, place), back, ...joined.slice(place)],
    ...moved,
    ...(idle && before.rest?.afterExercise === exercise && running ? { rest: { ...running, afterExercise: place } } : {}),
    ...(idle && before.lastSet?.exercise === exercise ? { lastSet: { ...before.lastSet, exercise: place }, upNext: before.upNext ?? null } : {}),
  };
}

// ----- notes ----------------------------------------------------------------

/** The newest note on a lift from an earlier workout. */
export function lastNote(sessions: readonly WorkoutSession[], ref: LiftExercise, excludeId?: string): string | null {
  const newest = sessions
    .filter((s) => s.kind === 'lift' && s.endedAt !== null && s.id !== excludeId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const s of newest) {
    const note = s.exercises.find((e) => e.note && sameExercise(e, ref))?.note;
    if (note) return note;
  }
  return null;
}
