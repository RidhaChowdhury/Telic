import { BLOCK_WEEKS, blockPhase, blockSets, newBlock } from './programs';
import type { BlockProgress, ExercisePlan, LiftingSettings, Program, Routine } from './types';
import { MAX_WARMUPS, warmupCounts } from './warmups';

/**
 * Changing a program's days. `position` (rotation) and `block.done` hold day
 * indexes, so every edit below moves them with the days: Up next and this
 * week's ticks keep pointing at the same sessions.
 */
const reindex = (p: Program, days: Program['days'], position: number, map: (i: number) => number | null): Program => ({
  ...p,
  days,
  position: days.length === 0 ? 0 : position,
  block: p.block && {
    ...p.block,
    done: p.block.done.flatMap((i) => {
      const to = map(i);
      return to === null ? [] : [to];
    }),
  },
});

/** Adds a routine (an id) or a rest day (null) at `at`. At the end if `at` is past it. */
export function insertDay(p: Program, at: number, day: string | null): Program {
  const i = Math.min(p.days.length, Math.max(0, at));
  const days = [...p.days.slice(0, i), day, ...p.days.slice(i)];
  const shift = (x: number) => (x >= i ? x + 1 : x);
  return reindex(p, days, p.days.length === 0 ? 0 : shift(p.position), shift);
}

/** Takes a day out. If it was up next, the day after it is up next (the first one, at the end). */
export function removeDay(p: Program, at: number): Program {
  if (at < 0 || at >= p.days.length) return p;
  const days = p.days.filter((_, i) => i !== at);
  const shift = (x: number) => (x < at ? x : x > at ? x - 1 : null);
  const position = p.position > at ? p.position - 1 : p.position === at && at >= days.length ? 0 : p.position;
  const out = reindex(p, days, position, shift);
  // Taking out the one day left to do ends the week, as finishing it would have.
  const b = out.block;
  const left = days.flatMap((d, i) => (d === null ? [] : [i]));
  if (b && blockPhase(b) !== 'finished' && left.length > 0 && left.every((i) => b.done.includes(i))) {
    return { ...out, block: { ...b, week: b.week + 1, done: [] } };
  }
  return out;
}

/** Moves a day from one place to another. */
export function moveDay(p: Program, from: number, to: number): Program {
  const n = p.days.length;
  if (from < 0 || from >= n) return p;
  const target = Math.min(n - 1, Math.max(0, to));
  if (target === from) return p;
  const days = [...p.days];
  const [day] = days.splice(from, 1);
  days.splice(target, 0, day!);
  const follow = (x: number) => {
    if (x === from) return target;
    if (from < target) return x > from && x <= target ? x - 1 : x;
    return x >= target && x < from ? x + 1 : x;
  };
  return reindex(p, days, follow(p.position), follow);
}

/** Rotation: continue from this day. Rest days and places past the end are ignored. */
export function startHere(p: Program, at: number): Program {
  return p.days[at] === null || p.days[at] === undefined || p.position === at ? p : { ...p, position: at };
}

/** Block length, 4 to 8 weeks, never shorter than the week the block is in. A finished block stays as it is. */
export function setBlockWeeks(p: Program, weeks: number): Program {
  const b = p.block;
  if (!b || blockPhase(b) === 'finished') return p;
  const next = Math.min(BLOCK_WEEKS.max, Math.max(BLOCK_WEEKS.min, b.week, Math.round(weeks)));
  return next === b.weeks ? p : { ...p, block: { ...b, weeks: next } };
}

/** A fresh block at week 1, as long as the last one (or 6 weeks the first time). */
export const startAnotherBlock = (p: Program): Program => ({ ...p, kind: 'block', block: newBlock(p.block?.weeks) });

/** Ends the block and goes back to a weekly rotation. The routines and days stay. */
export const endBlock = (p: Program): Program => ({ ...p, kind: 'rotation', block: null });

/** Sets in each week of a block for a session whose lifts have `base` sets: 17, 18, 19, 20, 21, 9. */
export function weekTotals(base: readonly number[], weeks: number): number[] {
  const block: BlockProgress = { weeks, week: 1, done: [] };
  return Array.from({ length: weeks }, (_, i) => blockSets(base, { ...block, week: i + 1 }).reduce((a, b) => a + b, 0));
}

export const SECONDS_PER_SET = 40;
/** Moving to a lift and loading it. */
export const SETUP_SECONDS = 60;

/**
 * About how long a session takes, in whole minutes rounded to 5: each set takes
 * 40 seconds, each lift needs a minute to set up, warm-ups count with their
 * short rest, and every set is followed by its lift's rest except the last.
 * A superset rests once per round.
 */
export function estimateMinutes(plans: readonly ExercisePlan[], sets: readonly number[], settings: LiftingSettings): number {
  const warm = warmupCounts(plans);
  let seconds = 0;
  const rests: number[] = [];
  plans.forEach((plan, i) => {
    const n = sets[i] ?? plan.sets;
    if (n <= 0) return;
    const w = Math.min(MAX_WARMUPS, warm[i]!);
    seconds += SETUP_SECONDS + (n + w) * SECONDS_PER_SET + w * settings.warmupRestSec;
    const group = plan.superset;
    const first = group === null || plans.findIndex((q) => q.superset === group) === i;
    if (!first) return;
    const rounds = group === null ? n : Math.max(...plans.flatMap((q, k) => (q.superset === group ? [sets[k] ?? q.sets] : [])));
    const rest = plan.restSec ?? settings.restSec[plan.liftType];
    for (let r = 0; r < rounds; r++) rests.push(rest);
  });
  rests.pop();
  seconds += rests.reduce((a, b) => a + b, 0);
  return seconds === 0 ? 0 : Math.max(5, Math.round(seconds / 300) * 5);
}


export interface SessionPreview {
  readonly lifts: number;
  /** Sets in the routine itself, before any block week. */
  readonly base: readonly number[];
  /** Sets of each lift as the workout will be built: base sets, plus the block week. */
  readonly counts: readonly number[];
  readonly sets: number;
  readonly minutes: number;
}

/** What starting `routine` in `program` builds today, worked out the same way startRoutine does. */
export function sessionPreview(routine: Routine, program: Program | null, settings: LiftingSettings): SessionPreview {
  const block = program?.kind === 'block' ? program.block : null;
  const base = routine.exercises.map((e) => e.sets);
  const counts = blockSets(base, block);
  return {
    lifts: base.length,
    base,
    counts,
    sets: counts.reduce((a, b) => a + b, 0),
    minutes: estimateMinutes(routine.exercises, counts, settings),
  };
}
