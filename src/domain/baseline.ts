import type { DayKey, DayMetrics } from './types';

/**
 * Personal baselines. Scores compare you to yourself, not to population norms:
 * an HRV of 45 ms is excellent for one person and a warning sign for another.
 */

/** Days of history needed before HRV or RHR count toward the score. */
export const MIN_BASELINE_DAYS = 7;
/** Rolling window for the baseline. */
export const BASELINE_WINDOW_DAYS = 30;

export interface Baseline {
  /** Centre of the window (median), in the transformed space. */
  readonly center: number;
  /** Robust spread (scaled MAD), floored so a very stable week doesn't make every wobble look dramatic. */
  readonly spread: number;
  readonly n: number;
}

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Median and MAD rather than mean and SD: one night of drinking or a sick day
 * should not drag the baseline for the next month.
 */
export function robustBaseline(values: readonly number[], minSpread: number): Baseline | null {
  if (values.length < MIN_BASELINE_DAYS) return null;
  const center = median(values);
  const mad = median(values.map((v) => Math.abs(v - center)));
  return { center, spread: Math.max(1.4826 * mad, minSpread), n: values.length };
}

/** A carried resting heart rate is the day before's reading again, so it is not another night. */
export function measuredRestingHr(day: DayMetrics): number | null {
  return day.restingHrCarried ? null : day.restingHr;
}

/** Earlier days that count towards the baseline: HRV or resting heart rate, whichever has more. */
export function nightsIn(days: readonly DayMetrics[], today: DayKey): number {
  const prior = days.filter((d) => d.day < today).slice(-BASELINE_WINDOW_DAYS);
  return Math.max(prior.filter((d) => d.hrv !== null).length, prior.filter((d) => measuredRestingHr(d) !== null).length);
}

/**
 * HRV is roughly log-normal, so it is compared on a log scale. Night-to-night
 * wrist HRV typically varies 10-20%, so a 10% move is the smallest that counts
 * as one full unit of spread, however stable your recent weeks were.
 */
export const HRV_MIN_SPREAD_LN = 0.1;
/** Resting HR noise from a wrist sensor is about 2 bpm day to day. */
export const RHR_MIN_SPREAD_BPM = 2;
