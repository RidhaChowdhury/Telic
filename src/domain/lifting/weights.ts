import { fromKg, toKg, type WeightUnit } from '../log';
import type { ExercisePlan, LiftingSettings } from './types';

/** Weights are stored in kg. Do the arithmetic in the user's unit, where plates are round numbers. */
const tidy = (n: number) => Math.round(n * 100) / 100;
export const inUnit = (kg: number, unit: WeightUnit) => tidy(fromKg(kg, unit));
export const addInUnit = (kg: number, delta: number, unit: WeightUnit) => toKg(tidy(inUnit(kg, unit) + delta), unit);

/** What one tap on the weight stepper moves, in the user's unit. */
export const stepperStep = (unit: WeightUnit) => (unit === 'lb' ? 5 : 2.5);

export const isBarbell = (p: Pick<ExercisePlan, 'equipment'>) => p.equipment === 'barbell';

/** Smallest total jump the plates allow for lifts without a bar (dumbbells, stacks). */
const looseStep = (unit: WeightUnit) => (unit === 'lb' ? 5 : 2.5);

const Q = 4; // Work in quarter units so 1.25 kg and 2.5 lb plates stay whole numbers.

/** Fewest plates for every reachable per-side weight up to `max`. */
function reachable(plates: readonly number[], max: number): { count: number[]; last: number[] } {
  const n = Math.max(0, Math.floor(max * Q + 1e-6));
  const count = new Array<number>(n + 1).fill(Infinity);
  const last = new Array<number>(n + 1).fill(0);
  count[0] = 0;
  const sizes = plates.map((p) => Math.round(p * Q)).filter((p) => p > 0);
  for (let w = 1; w <= n; w++) {
    for (const p of sizes) {
      if (p <= w && count[w - p]! + 1 < count[w]!) {
        count[w] = count[w - p]! + 1;
        last[w] = p;
      }
    }
  }
  return { count, last };
}

type Rack = Pick<LiftingSettings, 'bar' | 'plates'>;

/** Largest weight at or below `target` you can load on the bar. Never below the empty bar. */
export function floorToBar(target: number, rack: Rack, unit: WeightUnit): number {
  const bar = rack.bar[unit];
  const side = (target - bar) / 2;
  if (side <= 0) return bar;
  const { count } = reachable(rack.plates[unit], side);
  let w = count.length - 1;
  while (w > 0 && count[w] === Infinity) w--;
  return bar + (w / Q) * 2;
}

export function floorLoadable(target: number, equipment: string, rack: Rack, unit: WeightUnit): number {
  if (equipment === 'barbell') return floorToBar(target, rack, unit);
  const s = looseStep(unit);
  return Math.floor(target / s + 1e-6) * s;
}

export interface PlateMath {
  /** Plates for one side, heaviest first. */
  readonly perSide: readonly number[];
  /** Set when the exact weight can't be loaded: the nearest weight below that can. */
  readonly closest: number | null;
}

/** Plates per side for a barbell weight in the user's unit. Null below the bar's own weight. */
export function platesPerSide(total: number, rack: Rack, unit: WeightUnit): PlateMath | null {
  const bar = rack.bar[unit];
  if (total < bar) return null;
  const loaded = floorToBar(total, rack, unit);
  const { last } = reachable(rack.plates[unit], (loaded - bar) / 2);
  const perSide: number[] = [];
  for (let w = last.length - 1; w > 0; w -= last[w]!) perSide.push(last[w]! / Q);
  perSide.sort((a, b) => b - a);
  return { perSide, closest: Math.abs(loaded - total) < 0.01 ? null : loaded };
}
