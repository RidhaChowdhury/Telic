import { recoveryLine } from '@/domain/score';

import { history, morning, nightsIn, NOTHING, score, TODAY } from './nights';

/** The small line above the score, on Today and on Recovery. */
const line = (days: ReturnType<typeof history>, usual: number | null) => recoveryLine(score(days), nightsIn(days, TODAY), usual);

describe('something is missing', () => {
  // The same morning as the first test in score.test.ts: HRV 60, resting heart rate 33 and sleep 79 points.
  const all = { hrv: 50, restingHr: 57, asleepMin: 432 };

  it.each([
    ['HRV', { hrv: null }, { hrv: 0, restingHr: 25 / 55, sleep: 30 / 55 }, 58],
    ['resting heart rate', { restingHr: null }, { hrv: 45 / 75, restingHr: 0, sleep: 30 / 75 }, 68],
    ['sleep', { asleepMin: null }, { hrv: 45 / 70, restingHr: 25 / 70, sleep: 0 }, 50],
  ])('[REC-004] without %s the other two make up 100%%, and the score is partial', (_, gone, weights, expected) => {
    const r = morning({ ...all, ...gone });

    expect(r.components.hrv.weight).toBeCloseTo(weights.hrv);
    expect(r.components.restingHr.weight).toBeCloseTo(weights.restingHr);
    expect(r.components.sleep.weight).toBeCloseTo(weights.sleep);
    expect(r).toMatchObject({ score: expected, confidence: 'partial' });
  });

  it('[REC-004] says which one is missing, and gives it no value and no points', () => {
    expect(morning({ asleepMin: null }).components.sleep).toMatchObject({ state: 'missing', value: null, points: null });
  });

  it('[REC-004] with only sleep last night, sleep is the whole score and it is partial', () => {
    expect(morning({ hrv: null, restingHr: null, asleepMin: 432 })).toMatchObject({ score: 79, confidence: 'partial' });
  });

  it('[REC-004] an HRV with under 7 nights behind it is left out, as if it were missing', () => {
    // A new Watch: 6 nights of HRV, a month of resting heart rate.
    const r = score(history(30, { ...all, hrv: 20 }, (ago) => (ago > 6 ? { hrv: null } : {})));

    expect(r.components.hrv.weight).toBe(0);
    expect(r).toMatchObject({ score: 58, confidence: 'partial' });
  });

  it('[REC-004] with nothing last night there is no score, not a partial one and not 0', () => {
    expect(morning(NOTHING)).toMatchObject({ score: null, band: null, confidence: 'none' });
  });

  it('[TODAY-014] without HRV last night the line says partial', () => {
    expect(line(history(30, { hrv: null }), 71)).toBe('Recovery · usual 71 · partial');
  });

  it('[TODAY-014] says partial also before there is a usual score', () => {
    expect(line(history(7, { hrv: null }), null)).toBe('Recovery · partial');
  });

  it('[TODAY-014] does not say partial when nothing is missing, or when there is no score', () => {
    expect(line(history(30), 71)).toBe('Recovery · usual 71');
    expect(line(history(30, NOTHING), 71)).not.toContain('partial');
  });
});

describe('the first nights', () => {
  it('[REC-003] with 3 nights of history there is no score and no band, only 3 of 7 nights', () => {
    const days = history(3);

    expect(score(days)).toMatchObject({ score: null, band: null, confidence: 'calibrating' });
    expect(line(days, null)).toBe('Recovery · 3 of 7 nights');
  });

  it.each([0, 1, 6])('[REC-003] with %i nights of history it says so, and there is no score', (nights) => {
    expect(score(history(nights)).score).toBeNull();
    expect(line(history(nights), null)).toBe(`Recovery · ${nights} of 7 nights`);
  });

  it('[REC-003] a last night with only sleep does not make a score out of 3 nights', () => {
    // Three nights with the watch, then a night without it. The phone still knows the sleep.
    const days = history(3, { hrv: null, restingHr: null });

    expect(score(days)).toMatchObject({ score: null, band: null });
    expect(line(days, null)).toBe('Recovery · 3 of 7 nights');
  });

  it('[REC-003] still says 3 of 7 nights when nothing was recorded last night', () => {
    const days = history(3, NOTHING);

    expect(score(days)).toMatchObject({ score: null, band: null });
    expect(line(days, null)).toBe('Recovery · 3 of 7 nights');
  });

  it('[REC-003] shows what last night gave, with no usual beside it', () => {
    const { hrv, restingHr, sleep } = score(history(3)).components;

    expect(hrv).toMatchObject({ value: 50, baseline: null, points: null });
    expect(restingHr).toMatchObject({ value: 55, baseline: null, points: null });
    expect(sleep.value).toBe(480);
  });

  it('[REC-003] the first score comes with 7 nights of history, and the count is gone', () => {
    expect(score(history(7))).toMatchObject({ score: 72, confidence: 'full' });
    expect(line(history(7), null)).toBe('Recovery');
  });

  it('[REC-003] counts nights with a reading, not days that went by', () => {
    const days = history(30, {}, (ago) => (ago > 3 ? NOTHING : {}));

    expect(score(days).score).toBeNull();
    expect(line(days, null)).toBe('Recovery · 3 of 7 nights');
  });

  it('[REC-003] starts again after a long break: nights older than 30 days do not count', () => {
    const days = history(60, {}, (ago) => (ago > 3 && ago <= 30 ? NOTHING : {}));

    expect(score(days).score).toBeNull();
    expect(line(days, null)).toBe('Recovery · 3 of 7 nights');
  });
});
