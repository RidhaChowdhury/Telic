import { addDays } from '../dates';
import { buildDailyMetrics } from '../metrics';
import { bandFor, pointsFromZ, scoreDay, sleepPoints } from '../score';
import { DEFAULT_SETTINGS, type RawHealthData } from '../types';
import { night, sample, steadyRaw } from './helpers';

const LAST = '2026-12-16';
const FIRST = addDays(LAST, -29);

function scoreLast(raw: RawHealthData) {
  return scoreDay(buildDailyMetrics(raw, FIRST, LAST), DEFAULT_SETTINGS);
}

/** Replace the last day's readings. */
function withToday(
  raw: RawHealthData,
  patch: { hrv?: number | null; rhr?: number | null; sleepWake?: number | null },
): RawHealthData {
  const notToday = <T extends { at: Date }>(xs: readonly T[]) => xs.filter((x) => x.at < new Date(`${LAST}T00:00:00Z`));
  return {
    ...raw,
    hrv: patch.hrv === undefined ? raw.hrv : [...notToday(raw.hrv), ...(patch.hrv === null ? [] : [sample(LAST, 3, patch.hrv)])],
    restingHr:
      patch.rhr === undefined
        ? raw.restingHr
        : [...notToday(raw.restingHr), ...(patch.rhr === null ? [] : [sample(LAST, 12, patch.rhr)])],
    sleep:
      patch.sleepWake === undefined
        ? raw.sleep
        : [
            ...raw.sleep.filter((s) => s.end < new Date(`${LAST}T00:00:00Z`)),
            ...(patch.sleepWake === null ? [] : [night(LAST, 23, patch.sleepWake)]),
          ],
  };
}

describe('pointsFromZ', () => {
  it('maps a day exactly at baseline to 60 and is monotonic', () => {
    expect(Math.round(pointsFromZ(0))).toBe(60);
    expect(pointsFromZ(1)).toBeGreaterThan(80);
    expect(pointsFromZ(-1)).toBeLessThan(35);
    expect(pointsFromZ(-2)).toBeLessThan(pointsFromZ(-1));
  });
});

describe('sleepPoints', () => {
  it('gives full points at target with no debt', () => {
    expect(sleepPoints(480, 480, 0)).toBe(100);
  });
  it('penalises short sleep steeply', () => {
    expect(sleepPoints(432, 480, 0)).toBeCloseTo(0.75 * 75 + 25); // 90% of target
    expect(sleepPoints(288, 480, 0)).toBeCloseTo(25); // 60% of target -> duration 0
  });
  it('penalises weekly debt', () => {
    expect(sleepPoints(480, 480, 5 * 60)).toBeCloseTo(75 + 0.25 * 50);
  });
});

describe('scoreDay', () => {
  const steady = steadyRaw(LAST, 30);

  it('puts an at-baseline day with sleep on target in Maintain, not Push', () => {
    const r = scoreLast(steady);
    expect(r.confidence).toBe('full');
    expect(r.band).toBe('maintain');
    expect(r.score).toBeGreaterThanOrEqual(65);
  });

  it('drops hard when HRV crashes and RHR spikes after a short night', () => {
    const r = scoreLast(withToday(steady, { hrv: 32, rhr: 63, sleepWake: 4 }));
    expect(r.score).toBeLessThan(40);
    expect(r.band).toBe('recover');
    expect(r.components.hrv.deltaPct!).toBeLessThan(-0.3);
  });

  it('rewards a clearly good day', () => {
    const r = scoreLast(withToday(steady, { hrv: 62, rhr: 51 }));
    expect(r.band).toBe('push');
  });

  it('re-weights around missing HRV and marks the score partial (Fitbit via Google Health case)', () => {
    const r = scoreLast(withToday(steady, { hrv: null }));
    expect(r.confidence).toBe('partial');
    expect(r.components.hrv.state).toBe('missing');
    expect(r.components.hrv.weight).toBe(0);
    expect(r.components.restingHr.weight + r.components.sleep.weight).toBeCloseTo(1);
    expect(r.score).not.toBeNull();
  });

  it('reports calibrating with under 7 days of history, scoring sleep only', () => {
    const raw = steadyRaw(LAST, 4);
    const r = scoreDay(buildDailyMetrics(raw, addDays(LAST, -3), LAST), DEFAULT_SETTINGS);
    expect(r.confidence).toBe('calibrating');
    expect(r.components.hrv.state).toBe('calibrating');
    expect(r.components.sleep.weight).toBe(1);
  });

  it('returns no score when nothing was recorded', () => {
    const r = scoreDay(
      buildDailyMetrics({ hrv: [], restingHr: [], sleep: [], steps: [], workouts: [] }, LAST, LAST),
      DEFAULT_SETTINGS,
    );
    expect(r.score).toBeNull();
    expect(r.confidence).toBe('none');
  });

  it('is not dragged by a single outlier in the baseline window', () => {
    const outlier: RawHealthData = { ...steady, hrv: [...steady.hrv, sample(addDays(LAST, -10), 4, 5)] };
    const a = scoreLast(steady).components.hrv.baseline!;
    const b = scoreLast(outlier).components.hrv.baseline!;
    expect(Math.abs(a - b)).toBeLessThan(1);
  });
});

describe('bandFor', () => {
  it('uses fixed cut-offs', () => {
    expect(bandFor(75)).toBe('push');
    expect(bandFor(74)).toBe('maintain');
    expect(bandFor(45)).toBe('maintain');
    expect(bandFor(44)).toBe('recover');
  });
});
