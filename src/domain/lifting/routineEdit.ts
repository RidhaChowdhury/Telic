import { toKg, type WeightUnit } from '../log';
import { formatWeight } from './format';
import type { ExercisePlan, LiftingSettings, Routine } from './types';
import { warmupSets } from './warmups';
import { isBarbell } from './weights';

export const NEW_ROUTINE_NAME = 'New routine';
export const SETS = { min: 1, max: 10 } as const;
export const REPS = { min: 1, max: 30 } as const;
export const REST_STEP_SEC = 15;
export const REST_MAX_SEC = 10 * 60;

/** A superset is exactly two exercises next to each other. Anything else is cleared. */
export function normalize(plans: readonly ExercisePlan[]): ExercisePlan[] {
  return plans.map((p, i) => {
    if (p.superset === null) return p;
    const left = plans[i - 1]?.superset === p.superset;
    const right = plans[i + 1]?.superset === p.superset;
    const size = plans.filter((x) => x.superset === p.superset).length;
    const first = right && !left;
    const second = left && !right;
    return size === 2 && (first || second) ? p : { ...p, superset: null };
  });
}

/** Whether "Superset with next" is offered: both neighbours are free. */
export const canLink = (plans: readonly ExercisePlan[], i: number): boolean =>
  i >= 0 && i < plans.length - 1 && plans[i]!.superset === null && plans[i + 1]!.superset === null;

/** Links an exercise with the one after it. `group` is a fresh id. */
export function link(plans: readonly ExercisePlan[], i: number, group: string): ExercisePlan[] {
  if (!canLink(plans, i)) return [...plans];
  return plans.map((p, k) => (k === i || k === i + 1 ? { ...p, superset: group } : p));
}

/** Splits the superset an exercise belongs to. */
export function unlink(plans: readonly ExercisePlan[], i: number): ExercisePlan[] {
  const group = plans[i]?.superset ?? null;
  if (group === null) return [...plans];
  return plans.map((p) => (p.superset === group ? { ...p, superset: null } : p));
}

/**
 * Moves one exercise. Dropping it between the two halves of a superset puts it
 * past that pair instead; moving one half away from its partner splits the pair.
 */
export function move(plans: readonly ExercisePlan[], from: number, to: number): ExercisePlan[] {
  const end = plans.length - 1;
  if (from < 0 || from > end) return [...plans];
  let target = Math.min(end, Math.max(0, to));
  const moved = plans[from]!;
  const next = [...plans];
  next.splice(from, 1);
  next.splice(target, 0, moved);
  const before = next[target - 1];
  const after = next[target + 1];
  const inside =
    before && after && before.superset !== null && before.superset === after.superset && before.superset !== moved.superset;
  if (inside) {
    next.splice(target, 1);
    target = target + (to > from ? 1 : -1);
    next.splice(target, 0, moved);
  }
  return normalize(next);
}

/** Removes one exercise. Its superset partner is left on its own, so it is unlinked. */
export function remove(plans: readonly ExercisePlan[], i: number): ExercisePlan[] {
  return normalize(plans.filter((_, k) => k !== i));
}

/** Reorders any list. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(Math.min(next.length, Math.max(0, to)), 0, item!);
  return next;
}

/** Changing one end of the rep range keeps min at or under max by pulling the other end along. */
export function withRepRange(plan: ExercisePlan, end: 'min' | 'max', value: number): ExercisePlan {
  const v = Math.min(REPS.max, Math.max(REPS.min, Math.round(value)));
  return end === 'min'
    ? { ...plan, repMin: v, repMax: Math.max(plan.repMax, v) }
    : { ...plan, repMax: v, repMin: Math.min(plan.repMin, v) };
}

export const withSets = (plan: ExercisePlan, sets: number): ExercisePlan => ({
  ...plan,
  sets: Math.min(SETS.max, Math.max(SETS.min, Math.round(sets))),
});

/** An empty routine still called "New routine" (or nothing) was never filled in. */
export const isUntouched = (r: Routine): boolean =>
  r.exercises.length === 0 && (r.name.trim() === '' || r.name === NEW_ROUTINE_NAME);

export const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ') || NEW_ROUTINE_NAME;

/** Every superset holds exactly two neighbours. Used by tests. */
export function supersetsValid(plans: readonly ExercisePlan[]): boolean {
  const groups = new Map<string, number[]>();
  plans.forEach((p, i) => {
    if (p.superset !== null) groups.set(p.superset, [...(groups.get(p.superset) ?? []), i]);
  });
  return [...groups.values()].every((at) => at.length === 2 && at[1]! - at[0]! === 1);
}

/** "bar × 10, 135 × 5, 190 × 3": what the warm-ups will be, from the last top weight. Null when there are none to show. */
export function warmupPreview(
  count: number,
  topKg: number | null,
  plan: Pick<ExercisePlan, 'equipment'>,
  rack: Pick<LiftingSettings, 'bar' | 'plates'>,
  unit: WeightUnit,
): string {
  if (count <= 0) return 'No warm-up sets';
  if (topKg === null) return "Fills in once you've logged a weight";
  const barKg = toKg(rack.bar[unit], unit);
  return warmupSets(count, topKg, plan, rack, unit)
    .map((s) => {
      const bar = isBarbell(plan) && s.weightKg !== null && Math.abs(s.weightKg - barKg) < 1e-6;
      return `${bar ? 'bar' : formatWeight(s.weightKg ?? 0, unit)} × ${s.reps}`;
    })
    .join(', ');
}

/**
 * Where a dragged row lands: the index whose slot its centre has reached after
 * moving `dy` points. `slots` are the row heights including the gap under each.
 */
export function dropIndex(from: number, dy: number, slots: readonly number[]): number {
  let over = from;
  let travelled = 0;
  const dir = dy > 0 ? 1 : -1;
  for (let j = from + dir; j >= 0 && j < slots.length; j += dir) {
    if (Math.abs(dy) <= travelled + slots[j]! / 2) break;
    travelled += slots[j]!;
    over = j;
  }
  return over;
}
