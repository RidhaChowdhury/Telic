import type { LiftExercise, LiftSet, WeightUnit } from '../log';
import { formatSeconds } from '../workout';
import type { LiftingSettings } from './types';
import { inUnit, isBarbell, platesPerSide } from './weights';

/** 225, 102.5. No unit: screens show it once, not on every number. */
export const formatWeight = (kg: number, unit: WeightUnit) =>
  inUnit(kg, unit).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** "225 × 8". Sets without weight read "8 reps". An empty set reads "". */
export function formatSet(s: { weightKg: number | null; reps: number | null }, unit: WeightUnit): string {
  if (s.reps === null) return s.weightKg === null ? '' : formatWeight(s.weightKg, unit);
  return s.weightKg === null || s.weightKg === 0 ? `${s.reps} reps` : `${formatWeight(s.weightKg, unit)} × ${s.reps}`;
}

/**
 * What one set asks for, or what was done: "225 × 8", "205 × max" to failure,
 * "205 × 7, then 160 × max" for a drop set. In the middle of a drop set, its second part.
 */
export function formatGoal(s: LiftSet, unit: WeightUnit): string {
  const most = (x: { weightKg: number | null; reps: number | null }) =>
    x.weightKg === null || x.weightKg === 0 ? 'max reps' : `${formatWeight(x.weightKg, unit)} × max`;
  if (s.style === 'failure' && !s.done) return most(s);
  if (!s.drop) return formatSet(s, unit);
  if (s.dropping) return most(s.drop);
  return `${formatSet(s, unit)}, then ${s.done ? formatSet(s.drop, unit) : most(s.drop)}`;
}

/** "225 × 8, 8, 8, 7", grouping neighbours at the same weight: "225 × 8, 8 · 205 × 10". */
export function formatSets(sets: readonly LiftSet[], unit: WeightUnit): string {
  const groups: { kg: number | null; reps: number[] }[] = [];
  for (const s of sets) {
    if (s.reps === null) continue;
    const last = groups[groups.length - 1];
    if (last && last.kg === s.weightKg) last.reps.push(s.reps);
    else groups.push({ kg: s.weightKg, reps: [s.reps] });
  }
  return groups
    .map((g) => (g.kg ? `${formatWeight(g.kg, unit)} × ${g.reps.join(', ')}` : `${g.reps.join(', ')} reps`))
    .join(' · ');
}

/** "45 + 45 on each side", "just the bar", or null for lifts without a bar. */
export function formatPlates(
  e: LiftExercise,
  weightKg: number | null,
  settings: LiftingSettings,
  unit: WeightUnit,
): string | null {
  if (!e.plan || !isBarbell(e.plan) || weightKg === null) return null;
  const m = platesPerSide(inUnit(weightKg, unit), settings, unit);
  if (!m) return null;
  const plates = m.perSide.length ? `${m.perSide.join(' + ')} on each side` : 'just the bar';
  return m.closest === null ? plates : `${plates}, closest is ${m.closest}`;
}

/** "Set 3 of 4", "Warm-up 1 of 3". */
export function setLabel(e: LiftExercise, index: number): string {
  const kind = e.sets[index]?.kind === 'warmup' ? 'warmup' : 'work';
  const same = e.sets.map((s, i) => ((s.kind ?? 'work') === kind ? i : -1)).filter((i) => i >= 0);
  return `${kind === 'warmup' ? 'Warm-up' : 'Set'} ${same.indexOf(index) + 1} of ${same.length}`;
}

export const formatRest = formatSeconds;
