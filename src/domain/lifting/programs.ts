import { addDays } from '../dates';
import type { DayKey } from '../types';
import type { BlockProgress, Program, ProgramKind, Routine } from './types';

export const BLOCK_WEEKS = { min: 4, max: 8, default: 6 } as const;
export const DELOAD_WEIGHT = 0.9;

export const newBlock = (weeks: number = BLOCK_WEEKS.default): BlockProgress => ({
  weeks: Math.min(BLOCK_WEEKS.max, Math.max(BLOCK_WEEKS.min, Math.round(weeks))),
  week: 1,
  done: [],
});

/** Days whose routine still exists. A deleted routine leaves a gap that is simply passed over. */
const isTraining = (p: Program, routines: readonly Routine[], i: number) => {
  const id = p.days[i];
  return id !== null && id !== undefined && routines.some((r) => r.id === id);
};
const trainingDays = (p: Program, routines: readonly Routine[]) =>
  p.days.map((_, i) => i).filter((i) => isTraining(p, routines, i));

export type BlockPhase = 'build' | 'deload' | 'finished';
export function blockPhase(b: BlockProgress): BlockPhase {
  return b.week > b.weeks ? 'finished' : b.week === b.weeks ? 'deload' : 'build';
}

/** Whole days from a to b. */
function daysBetween(a: DayKey, b: DayKey): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Rotation days from today on, rest days included. Rest days are used up by
 * days that pass without training; training days wait, so a missed day slides
 * the order and never skips one.
 */
export function rotationFrom(p: Program, routines: readonly Routine[], today: DayKey, length: number): (number | null)[] {
  const n = p.days.length;
  if (n === 0 || trainingDays(p, routines).length === 0) return [];
  let i = ((p.position % n) + n) % n;
  let restUsed = p.lastDay === null ? n : Math.max(0, daysBetween(p.lastDay, today) - 1);
  while (!isTraining(p, routines, i) && (restUsed > 0 || p.days[i] !== null)) {
    if (p.days[i] === null) restUsed--;
    i = (i + 1) % n;
  }
  const out: (number | null)[] = [];
  while (out.length < length) {
    if (p.days[i] === null) out.push(null);
    else if (isTraining(p, routines, i)) out.push(i);
    i = (i + 1) % n;
  }
  return out;
}

export interface UpNext {
  readonly dayIndex: number;
  readonly routine: Routine;
  /** Rotation only: today is a rest day in the order. The session can still be started. */
  readonly restToday: boolean;
}

/** The session to offer. Null for a routine list, an empty program or a finished block. */
export function upNext(p: Program, routines: readonly Routine[], today: DayKey): UpNext | null {
  const make = (dayIndex: number, restToday: boolean): UpNext | null => {
    const routine = routines.find((r) => r.id === p.days[dayIndex]);
    return routine ? { dayIndex, routine, restToday } : null;
  };
  if (p.kind === 'list') return null;
  if (p.kind === 'block') {
    if (!p.block || blockPhase(p.block) === 'finished') return null;
    const next = trainingDays(p, routines).find((i) => !p.block!.done.includes(i));
    return next === undefined ? null : make(next, false);
  }
  const ahead = rotationFrom(p, routines, today, p.days.length * 2);
  const next = ahead.find((i) => i !== null);
  return next === undefined || next === null ? null : make(next, ahead[0] === null && p.lastDay !== today);
}

/**
 * Program after a session of `dayIndex` is finished. In a rotation only the
 * session that was up next moves the order; doing another day early leaves the
 * order alone. A block week ends when all of its sessions are done.
 */
export function afterSession(p: Program, routines: readonly Routine[], dayIndex: number, day: DayKey): Program {
  if (p.kind === 'list') return { ...p, lastDay: day };
  if (p.kind === 'rotation') {
    const due = upNext(p, routines, day)?.dayIndex;
    return due === dayIndex ? { ...p, position: (dayIndex + 1) % p.days.length, lastDay: day } : p;
  }
  const b = p.block ?? newBlock();
  if (blockPhase(b) === 'finished' || b.done.includes(dayIndex)) return { ...p, lastDay: day };
  const done = [...b.done, dayIndex];
  const over = trainingDays(p, routines).every((i) => done.includes(i));
  return { ...p, lastDay: day, block: over ? { ...b, week: b.week + 1, done: [] } : { ...b, done } };
}

/** Same routines, order and place in the order; a block starts at week 1. */
export function withKind(p: Program, kind: ProgramKind, weeks?: number): Program {
  if (kind === p.kind) return p;
  return { ...p, kind, block: kind === 'block' ? (p.block ?? newBlock(weeks)) : p.block };
}

export const startDeload = (b: BlockProgress): BlockProgress => ({ ...b, week: b.weeks, done: [] });

/**
 * Sets per exercise for a block week. Build weeks add one set to the session
 * each week, given to its lifts in order. The deload does half of week 1's
 * sets, rounded up, with at least one set of everything.
 */
export function blockSets(base: readonly number[], block: BlockProgress | null): number[] {
  if (!block || base.length === 0) return [...base];
  if (blockPhase(block) !== 'deload') {
    const extra = Math.max(0, Math.min(block.week, block.weeks - 1) - 1);
    return base.map((s, i) => s + Math.floor(extra / base.length) + (i < extra % base.length ? 1 : 0));
  }
  const goal = Math.ceil(base.reduce((a, b) => a + b, 0) / 2);
  const out = base.map((s) => Math.max(1, Math.floor(s / 2)));
  let left = goal - out.reduce((a, b) => a + b, 0);
  for (let i = 0; i < out.length && left > 0; i++) {
    if (out[i]! < base[i]!) {
      out[i]!++;
      left--;
    }
  }
  return out;
}

export interface WeekDay {
  readonly day: DayKey;
  readonly label: string;
  readonly state: 'done' | 'rest' | 'today' | 'ahead';
}

/** Monday to Sunday for the strip on the start screen: what was done, then the order from today. */
export function weekStrip(
  p: Program,
  routines: readonly Routine[],
  finished: readonly { day: DayKey; title: string }[],
  today: DayKey,
): WeekDay[] {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(today, -dow);
  const trainedToday = finished.some((f) => f.day === today);
  // When today is already done, the order carries on tomorrow.
  const start = trainedToday ? addDays(today, 1) : today;
  const ahead = p.kind === 'rotation' ? rotationFrom(p, routines, start, 7) : [];
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const was = finished.filter((f) => f.day === day);
    if (was.length) return { day, label: was[was.length - 1]!.title, state: 'done' as const };
    if (day < today) return { day, label: 'Rest', state: 'rest' as const };
    const at = ahead[daysBetween(start, day)];
    const routine = at === null || at === undefined ? null : routines.find((r) => r.id === p.days[at]);
    if (!routine) return { day, label: 'Rest', state: 'rest' as const };
    return { day, label: routine.name, state: day === today ? ('today' as const) : ('ahead' as const) };
  });
}
