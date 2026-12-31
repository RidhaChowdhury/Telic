import {
  BASELINE_WINDOW_DAYS,
  HRV_MIN_SPREAD_LN,
  measuredRestingHr,
  median,
  MIN_BASELINE_DAYS,
  RHR_MIN_SPREAD_BPM,
  robustBaseline,
} from './baseline';
import { addDays } from './dates';
import type { Band, ComponentKey, ComponentResult, DayKey, DayMetrics, RecoveryResult, Settings } from './types';

/**
 * Telic recovery score, 0-100.
 *
 *   HRV         45%   overnight HRV vs your 30-day baseline, log scale
 *   Resting HR  25%   vs your 30-day baseline, lower is better
 *   Sleep       30%   last night vs your target (75%) + 7-night debt (25%)
 *
 * HRV and RHR are turned into a z-like number (how many "typical swings"
 * you are from baseline) and then mapped through a logistic curve: a day
 * exactly at baseline is 60, one typical swing better is about 82, one worse
 * about 33. With sleep on target, an at-baseline day scores ~72: Maintain.
 * Push has to be earned by being better than your normal, not just normal. Missing inputs are dropped and the remaining
 * weights re-normalised; the result is labelled `partial`. With no baseline for HRV or resting HR yet there is no
 * score at all: sleep alone would be a number that says nothing about how this person recovers.
 */
export const WEIGHTS: Readonly<Record<ComponentKey, number>> = { hrv: 0.45, restingHr: 0.25, sleep: 0.3 };

export const BANDS = { push: 75, maintain: 45 } as const;

/** z = 0 -> 60, +1 -> 82, -1 -> 33, -2 -> 14. */
export function pointsFromZ(z: number): number {
  return 100 / (1 + Math.exp(-(1.1 * z + 0.4)));
}

export function bandFor(score: number): Band {
  if (score >= BANDS.push) return 'push';
  if (score >= BANDS.maintain) return 'maintain';
  return 'recover';
}

const clamp = (x: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, x));

/**
 * Sleep is scored against an absolute target, not a baseline: chronically
 * short sleep should never look "normal" just because it is habitual.
 *
 * Duration: full points at target; every 1% short costs 2.5 points
 * (90% of target = 75, 80% = 50, 60% = 0).
 * Debt: 10 points per hour of shortfall over the last 7 nights.
 */
export function sleepPoints(asleepMin: number, needMin: number, weekDebtMin: number): number {
  const ratio = asleepMin / needMin;
  const duration = ratio >= 1 ? 100 : clamp(100 - (1 - ratio) * 250);
  const debt = clamp(100 - (weekDebtMin / 60) * 10);
  return 0.75 * duration + 0.25 * debt;
}

function component(key: ComponentKey, partial: Omit<ComponentResult, 'key' | 'weight'>): ComponentResult {
  return { key, weight: 0, ...partial };
}

/**
 * @param history Daily metrics in ascending order, ending with the day to score.
 */
export function scoreDay(history: readonly DayMetrics[], settings: Settings): RecoveryResult {
  const today = history[history.length - 1];
  if (!today) throw new Error('scoreDay needs at least one day');
  const prior = history.slice(Math.max(0, history.length - 1 - BASELINE_WINDOW_DAYS), history.length - 1);

  // HRV
  const hrvBase = robustBaseline(
    prior.flatMap((d) => (d.hrv ? [Math.log(d.hrv)] : [])),
    HRV_MIN_SPREAD_LN,
  );
  let hrv: ComponentResult;
  if (today.hrv === null) {
    hrv = component('hrv', {
      value: null,
      baseline: hrvBase ? Math.exp(hrvBase.center) : null,
      deltaPct: null,
      points: null,
      state: 'missing',
    });
  } else if (!hrvBase) {
    hrv = component('hrv', { value: today.hrv, baseline: null, deltaPct: null, points: null, state: 'calibrating' });
  } else {
    const z = (Math.log(today.hrv) - hrvBase.center) / hrvBase.spread;
    const base = Math.exp(hrvBase.center);
    hrv = component('hrv', {
      value: today.hrv,
      baseline: base,
      deltaPct: today.hrv / base - 1,
      points: pointsFromZ(z),
      state: 'ok',
    });
  }

  // Resting HR (inverted: higher than baseline is worse)
  const rhrBase = robustBaseline(
    prior.flatMap((d) => {
      const bpm = measuredRestingHr(d);
      return bpm ? [bpm] : [];
    }),
    RHR_MIN_SPREAD_BPM,
  );
  let restingHr: ComponentResult;
  if (today.restingHr === null) {
    restingHr = component('restingHr', {
      value: null,
      baseline: rhrBase?.center ?? null,
      deltaPct: null,
      points: null,
      state: 'missing',
    });
  } else if (!rhrBase) {
    restingHr = component('restingHr', {
      value: today.restingHr,
      baseline: null,
      deltaPct: null,
      points: null,
      state: 'calibrating',
    });
  } else {
    const z = -(today.restingHr - rhrBase.center) / rhrBase.spread;
    restingHr = component('restingHr', {
      value: today.restingHr,
      baseline: rhrBase.center,
      deltaPct: today.restingHr / rhrBase.center - 1,
      points: pointsFromZ(z),
      state: 'ok',
    });
  }

  // Sleep
  let sleep: ComponentResult;
  if (!today.sleep) {
    sleep = component('sleep', { value: null, baseline: settings.sleepNeedMin, deltaPct: null, points: null, state: 'missing' });
  } else {
    const week = history.slice(-7);
    const weekDebtMin = week.reduce((acc, d) => acc + (d.sleep ? Math.max(0, settings.sleepNeedMin - d.sleep.asleepMin) : 0), 0);
    sleep = component('sleep', {
      value: today.sleep.asleepMin,
      baseline: settings.sleepNeedMin,
      deltaPct: today.sleep.asleepMin / settings.sleepNeedMin - 1,
      points: sleepPoints(today.sleep.asleepMin, settings.sleepNeedMin, weekDebtMin),
      state: 'ok',
    });
  }

  const parts = { hrv, restingHr, sleep };
  const usable = (Object.keys(parts) as ComponentKey[]).filter((k) => parts[k].points !== null);
  const totalWeight = usable.reduce((a, k) => a + WEIGHTS[k], 0);

  const weighted = { ...parts };
  let total = 0;
  for (const k of usable) {
    const w = WEIGHTS[k] / totalWeight;
    weighted[k] = { ...parts[k], weight: w };
    total += w * parts[k].points!;
  }

  const learning = !hrvBase && !rhrBase;
  if (learning || usable.length === 0) {
    const recorded = history.some((d) => d.hrv !== null || d.restingHr !== null || d.sleep !== null);
    const confidence = learning && recorded ? 'calibrating' : 'none';
    return { day: today.day, score: null, band: null, confidence, components: weighted };
  }

  const score = Math.round(total);
  const confidence = usable.length === 3 ? 'full' : 'partial';
  return { day: today.day, score, band: bandFor(score), confidence, components: weighted };
}

/**
 * The small line above the score.
 *
 * @param nights Earlier nights with a reading, from `nightsIn`. Last night is not one of them.
 */
export function recoveryLine(result: RecoveryResult, nights: number, usual: number | null): string {
  const line = ['Recovery'];
  if (result.score === null && nights < MIN_BASELINE_DAYS) line.push(`${nights} of ${MIN_BASELINE_DAYS} nights`);
  else if (usual !== null) line.push(`usual ${usual}`);
  if (result.confidence === 'partial') line.push('partial');
  return line.join(' · ');
}

/**
 * Your usual score: the median over the 30 calendar days before `today`, leaving
 * out calibrating days and days with no score. Null with fewer than 7 left.
 */
export function usualScore(results: readonly RecoveryResult[], today: DayKey): number | null {
  const from = addDays(today, -BASELINE_WINDOW_DAYS);
  const scores = results
    .filter((r) => r.day >= from && r.day < today && r.confidence !== 'calibrating')
    .flatMap((r) => (r.score === null ? [] : [r.score]));
  return scores.length >= MIN_BASELINE_DAYS ? Math.round(median(scores)) : null;
}

/** Scores every day in `history`, each against the days before it. */
export function scoreHistory(history: readonly DayMetrics[], settings: Settings): RecoveryResult[] {
  return history.map((_, i) => scoreDay(history.slice(0, i + 1), settings));
}
