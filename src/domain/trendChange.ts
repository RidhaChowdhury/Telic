import { addDays } from './dates';
import { median } from './baseline';
import type { DayKey } from './types';

/** Days in each of the two windows being compared. */
export const TREND_DAYS = 14;
const MIN_READINGS = 3;

export interface TrendPoint {
  readonly day: DayKey;
  readonly value: number | null;
}

/**
 * How the last 14 days compare with the 14 before them: the later figure minus
 * the earlier one, or null when there is too little to compare.
 *
 * `median` is for daily measures and needs 3 readings in each window. `total`
 * is for amounts that add up: it leaves out today, which is not over yet, and
 * needs every day of both windows, so that equal spans are compared.
 * `excludeToday` does the same for a median of something still being logged.
 */
export function trendChange(
  points: readonly TrendPoint[],
  { today, mode, excludeToday = false }: { today: DayKey; mode: 'median' | 'total'; excludeToday?: boolean },
): number | null {
  const end = mode === 'total' || excludeToday ? addDays(today, -1) : today;
  const split = addDays(end, -TREND_DAYS);
  const start = addDays(split, -TREND_DAYS);
  const readings = (after: DayKey, upTo: DayKey) =>
    points.flatMap((p) => (p.value !== null && p.day > after && p.day <= upTo ? [p.value] : []));
  const before = readings(start, split);
  const recent = readings(split, end);
  const needed = mode === 'total' ? TREND_DAYS : MIN_READINGS;
  if (before.length < needed || recent.length < needed) return null;
  const figure = mode === 'total' ? (xs: number[]) => xs.reduce((a, x) => a + x, 0) : median;
  return figure(recent) - figure(before);
}
