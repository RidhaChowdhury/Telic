import type { LiftExercise, LiftSet, WeightUnit, WorkoutSession } from '@/domain/log';
import { formatSet, formatWeight, workSets } from '@/domain/lifting';

/** "6 to 8 reps", or "8 reps" when the range is one number. */
export const repRangeText = (min: number, max: number) => (min === max ? `${max} reps` : `${min} to ${max} reps`);

/** "225 for 8, 8, 8, 7", or "225 for 8, 8 · 205 for 10" when the weight changes. Null before the first set has reps. */
export function todayLine(sets: readonly LiftSet[], unit: WeightUnit): string | null {
  const groups: { kg: number | null; reps: number[] }[] = [];
  for (const s of workSets(sets)) {
    if (s.reps === null) continue;
    const last = groups[groups.length - 1];
    if (last && last.kg === s.weightKg) last.reps.push(s.reps);
    else groups.push({ kg: s.weightKg, reps: [s.reps] });
  }
  if (groups.length === 0) return null;
  return groups.map((g) => (g.kg ? `${formatWeight(g.kg, unit)} for ${g.reps.join(', ')}` : `${g.reps.join(', ')} reps`)).join(' · ');
}

/** Work sets done and in total, for "2 of 17 sets". Warm-ups never count. */
export function workProgress(s: WorkoutSession): { done: number; total: number } {
  const all = s.exercises.flatMap((e) => workSets(e.sets));
  return { done: all.filter((x) => x.done).length, total: all.length };
}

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
