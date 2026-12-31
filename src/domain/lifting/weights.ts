import { fromKg, toKg, type WeightUnit } from '../log';
import type { ExercisePlan, LiftingSettings } from './types';

/** Weights are stored in kg. Do the arithmetic in the user's unit, where plates are round numbers. */
const tidy = (n: number) => Math.round(n * 100) / 100;
export const inUnit = (kg: number, unit: WeightUnit) => tidy(fromKg(kg, unit));
export const addInUnit = (kg: number, delta: number, unit: WeightUnit) => toKg(tidy(inUnit(kg, unit) + delta), unit);

/** What one tap on the weight stepper moves, in the user's unit. */
export const stepperStep = (unit: WeightUnit) => (unit === 'lb' ? 5 : 2.5);

export const isBarbell = (p: Pick<ExercisePlan, 'equipment'>) => p.equipment === 'barbell';

/**
 * What a lift is loaded with, when the person has not said what their gym has:
 *   bar        their bar and pairs of their plates
 *   pairs      pairs of plates on something whose own weight nobody told us
 *   belt       single plates, hung on a belt or held, or nothing
 *   stack      a pin in a stack, at least one plate of it
 *   dumbbell   a pair off the rack
 *   free       one piece nobody has a list of: kettlebells, balls, bands
 */
type Kind = 'bar' | 'pairs' | 'belt' | 'stack' | 'dumbbell' | 'free';

const KINDS: Readonly<Record<string, Kind>> = {
  barbell: 'bar',
  trap_bar: 'pairs',
  ez_bar: 'pairs',
  smith_machine: 'pairs',
  leg_press: 'pairs',
  hack_squat: 'pairs',
  sled: 'pairs',
  hip_thrust_machine: 'pairs',
  plate_loaded_dip_machine: 'pairs',
  plate_loaded_lateral_raise_machine: 'pairs',
  cable: 'stack',
  leg_curl: 'stack',
  leg_extension: 'stack',
  pec_deck: 'stack',
  dumbbell: 'dumbbell',
  bodyweight: 'belt',
  pull_up_bar: 'belt',
  dip_station: 'belt',
  rings: 'belt',
  suspension_trainer: 'belt',
  ab_wheel: 'belt',
  flat_bench: 'belt',
  stability_ball: 'belt',
  bosu_ball: 'belt',
  plyo_box: 'belt',
  climbing_rope: 'belt',
  glute_ham_developer: 'belt',
};

export const kindOf = (equipment: string): Kind => KINDS[equipment] ?? (/machine$/.test(equipment) ? 'stack' : 'free');

/** The steps of what is not made of plates. Kettlebells in kilograms are even numbers. */
const STEP: Readonly<Record<'stack' | 'dumbbell' | 'free', Readonly<Record<WeightUnit, number>>>> = {
  stack: { lb: 10, kg: 5 },
  dumbbell: { lb: 5, kg: 2.5 },
  free: { lb: 5, kg: 2 },
};

/** The most Telic takes. */
const MOST: Readonly<Record<WeightUnit, number>> = { lb: 1500, kg: 680 };

const Q = 4; // Work in quarter units so 1.25 kg and 2.5 lb plates stay whole numbers.

/** Fewest plates for every reachable weight up to `max`, and the last one put on. */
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

const known = new Map<string, readonly number[]>();

/** Every weight this equipment can make, lightest first, in the person's unit. */
export function loads(equipment: string, rack: Rack, unit: WeightUnit): readonly number[] {
  const kind = kindOf(equipment);
  const key = [kind, unit, rack.bar[unit], ...rack.plates[unit]].join(' ');
  const before = known.get(key);
  if (before) return before;
  let all: number[];
  if (kind === 'stack' || kind === 'dumbbell' || kind === 'free') {
    const step = STEP[kind][unit];
    all = Array.from({ length: Math.floor(MOST[unit] / step) + 1 }, (_, i) => i * step);
    if (kind === 'stack') all.shift();
  } else {
    const bar = kind === 'bar' ? rack.bar[unit] : 0;
    const sides = kind === 'belt' ? 1 : 2;
    const { count } = reachable(rack.plates[unit], (MOST[unit] - bar) / sides);
    all = count.flatMap((n, w) => (n === Infinity ? [] : [bar + (w / Q) * sides]));
  }
  // One rack for a person. Only somebody flicking plates on and off in Settings makes more.
  if (known.size > 40) known.clear();
  known.set(key, all);
  return all;
}

/** The nearest weight that can be loaded. A tie goes lighter. */
export function nearestLoadable(weight: number, equipment: string, rack: Rack, unit: WeightUnit): number {
  // Nobody has said which pieces there are, so any of them may be.
  if (kindOf(equipment) === 'free') return Math.min(MOST[unit], Math.max(0, weight));
  return loads(equipment, rack, unit).reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best));
}

/** Largest weight at or below `target` that can be loaded, or else the smallest there is. */
export function floorLoadable(target: number, equipment: string, rack: Rack, unit: WeightUnit): number {
  const all = loads(equipment, rack, unit);
  return all.findLast((w) => w <= target + 1e-6) ?? all[0]!;
}

export interface PlateMath {
  /** Plates for one side, heaviest first. */
  readonly perSide: readonly number[];
  /** Set when the exact weight can't be loaded: the nearest one that can. */
  readonly closest: number | null;
}

/** Plates per side for a barbell weight in the user's unit. Null below the bar's own weight. */
export function platesPerSide(total: number, rack: Rack, unit: WeightUnit): PlateMath | null {
  const bar = rack.bar[unit];
  if (total < bar) return null;
  const loaded = nearestLoadable(total, 'barbell', rack, unit);
  const { last } = reachable(rack.plates[unit], (loaded - bar) / 2);
  const perSide: number[] = [];
  for (let w = last.length - 1; w > 0; w -= last[w]!) perSide.push(last[w]! / Q);
  perSide.sort((a, b) => b - a);
  return { perSide, closest: Math.abs(loaded - total) < 0.01 ? null : loaded };
}
