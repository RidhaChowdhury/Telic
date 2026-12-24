import { formatSet } from '@/domain/lifting';
import type { LiftExercise, LiftSet, WeightUnit } from '@/domain/log';

/** "6 to 8 reps", or "8 reps" when the range is one number. */
export const repRangeText = (min: number, max: number) => (min === max ? `${max} reps` : `${min} to ${max} reps`);

/** What the same work set was last time, from the past session's work sets: "225 × 7". Null when there was none. */
export function lastTime(past: readonly LiftSet[], workIndex: number, unit: WeightUnit): string | null {
  const s = past[workIndex];
  if (!s || !s.done || s.reps === null) return null;
  return formatSet(s, unit);
}

/** Index of each set among its kind: work sets 1, 2, 3... and warm-ups 1, 2... */
export function numbering(e: LiftExercise): { kind: 'work' | 'warmup'; n: number }[] {
  let work = 0;
  let warm = 0;
  return e.sets.map((x) => (x.kind === 'warmup' ? { kind: 'warmup', n: ++warm } : { kind: 'work', n: ++work }));
}

/** "3 sets left", "1 set left". */
export const setsLeft = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'} left`;
