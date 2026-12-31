import type { WeightUnit } from '@/domain/log';
import { size, space, type } from '@/ui/tokens';

/** From one weight to the next on the dial. Wide enough to stop on the one you want with a thumb that shakes. */
export const GAP = space.m;

/** Where a weight stands on the dial, counted in weights that can be loaded: 207.5 is half way from 205 to 210. */
export function placeOf(loads: readonly number[], weight: number | null): number {
  if (weight === null) return 0;
  const above = loads.findIndex((w) => w > weight + 0.01);
  if (above === 0) return 0;
  if (above < 0) return loads.length - 1;
  const from = loads[above - 1]!;
  return above - 1 + Math.max(0, weight - from) / (loads[above]! - from);
}

/** The place under the mark after a drag of `dx` points. To the left is heavier: the dial moves with the finger. */
export const dragged = (loads: readonly number[], start: number, dx: number) =>
  Math.min(loads.length - 1, Math.max(0, start - dx / GAP));

const ROUND: Readonly<Record<WeightUnit, readonly number[]>> = { lb: [10, 25, 50, 100], kg: [10, 20, 50, 100] };

/** Which weights are written on the dial: round ones, at least four apart so that two never touch. */
export function written(loads: readonly number[], near: number, unit: WeightUnit): number {
  const i = Math.min(loads.length - 1, Math.max(1, Math.round(near)));
  const step = i > 0 ? loads[i]! - loads[i - 1]! : 1;
  return ROUND[unit].find((n) => n >= step * 4) ?? 100;
}

/** Larger text than this would push the number off its own field. */
export const MAX_SCALE = 1.5;
/** A digit is this wide, as a share of its size. A point takes less than half of that. */
const DIGIT = 0.6;

/** The largest of our sizes at which a number fits between its two keys. */
export function readoutFont(text: string, width: number, fontScale: number) {
  const room = width - 2 * (space.m + space.m + size.button + space.s);
  const digits = Math.max(2, text.length - (text.includes('.') ? 0.6 : 0));
  const fits = (t: { fontSize: number }) => digits * DIGIT * t.fontSize * Math.min(MAX_SCALE, fontScale) <= room;
  return [type.readout, type.largeTitle].find(fits) ?? type.value;
}
