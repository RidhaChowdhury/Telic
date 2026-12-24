import { formatGoal, formatSet, setLabel, shortNames, type SetRef } from '@/domain/lifting';
import type { LiftExercise, LiftSet, WeightUnit, WorkoutSession } from '@/domain/log';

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

/** "Set 3", "Warm-up 2" */
export const setName = (e: LiftExercise, set: number) => setLabel(e, set).replace(/ of .*/, '');

/**
 * The set that was just logged, for the line with Undo: "Set 2 logged, 205 × 8".
 * With `named`, which lift it was on: "Pushdown: set 2 logged, 70 × 16".
 */
export function loggedLine(s: WorkoutSession, at: SetRef, unit: WeightUnit, named: boolean): { text: string; undo: string } {
  const e = s.exercises[at.exercise]!;
  const load = formatGoal(e.sets[at.set]!, unit);
  const set = setName(e, at.set);
  const text = `${named ? `${shortNames(s.exercises.map((x) => x.name))[at.exercise]}: ${set.toLowerCase()}` : set} logged${load ? `, ${load}` : ''}`;
  return { text, undo: `Undo ${set.toLowerCase()} of ${e.name}${load ? `, ${load}` : ''}. It goes back to not done` };
}

/** "3 sets left", "1 set left". */
export const setsLeft = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'} left`;
