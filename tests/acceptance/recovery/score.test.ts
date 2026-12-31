import { bandFor } from '@/domain/score';

import { history, morning, score } from './nights';

// Points come from docs/scoring.md. At your usual: 60. One spread better: 82. One spread worse: 33.
// After 30 equal nights the spread is its floor: 2 bpm for resting heart rate, 10% for HRV.

describe('the recovery score', () => {
  it('[REC-001] is 45% HRV, 25% resting heart rate and 30% sleep', () => {
    // HRV as usual: 60. Resting heart rate 2 bpm over: 33. Sleep 90% of the target: 79.
    const r = morning({ restingHr: 57, asleepMin: 432 });

    expect(r.components.hrv.weight).toBeCloseTo(0.45);
    expect(r.components.restingHr.weight).toBeCloseTo(0.25);
    expect(r.components.sleep.weight).toBeCloseTo(0.3);
    expect(r.components.hrv.points).toBeCloseTo(59.87, 1);
    expect(r.components.restingHr.points).toBeCloseTo(33.18, 1);
    expect(r.components.sleep.points).toBeCloseTo(79.25, 1);
    expect(r).toMatchObject({ score: 59, confidence: 'full' });
  });

  it('[REC-001] an ordinary day after enough sleep is 72, so Push has to be earned', () => {
    expect(morning({})).toMatchObject({ score: 72, band: 'maintain' });
  });

  it('[REC-001] a lower resting heart rate than usual is better', () => {
    expect(morning({ restingHr: 53 }).components.restingHr.points).toBeCloseTo(81.76, 1);
  });

  it.each([
    ['higher', 1.1, 82],
    ['lower', 1 / 1.1, 33],
  ])('[REC-001] an HRV 10%% %s than usual is one spread', (_, times, points) => {
    expect(Math.abs(morning({ hrv: 50 * times }).components.hrv.points! - points)).toBeLessThan(2);
  });

  it('[REC-001] the same change says less for a person whose readings vary more', () => {
    // 51, 55 and 59 bpm in turn. The usual is 55, as for the steady person, and 4 away from it is an ordinary day.
    const varied = score(history(30, { restingHr: 51 }, (ago) => ({ restingHr: 51 + (ago % 3) * 4 }))).components.restingHr;
    const steady = morning({ restingHr: 51 }).components.restingHr;

    expect([varied.baseline, steady.baseline]).toEqual([55, 55]);
    expect(varied.points).toBeLessThan(steady.points! - 5);
    expect(varied.points).toBeGreaterThan(65);
  });

  it('[REC-001] one sick night in the history does not move the usual', () => {
    const days = history(30, {}, (ago) => (ago === 5 ? { hrv: 12, restingHr: 88 } : {}));

    expect(score(days).score).toBe(72);
  });

  it('[REC-001] your usual is the 30 days before today: not today, and nothing older', () => {
    const days = history(60, { hrv: 90, restingHr: 48 }, (ago) => (ago > 30 ? { hrv: 100, restingHr: 80 } : {}));

    expect(score(days).components.hrv.baseline).toBeCloseTo(50);
    expect(score(days).components.restingHr.baseline).toBeCloseTo(55);
  });

  it.each([
    ['the best readings there could be', { hrv: 500, restingHr: 20, asleepMin: 1440 }],
    ['the worst readings there could be', { hrv: 1, restingHr: 200, asleepMin: 1 }],
  ])('[REC-001] stays a whole number from 0 to 100 with %s', (_, today) => {
    const r = morning(today);

    expect(Number.isInteger(r.score)).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});

describe('the sleep part', () => {
  const points = (days: Parameters<typeof score>[0], target?: number) => score(days, target).components.sleep.points;

  // Three quarters is last night against the target, one quarter the shortfall of the last 7 nights.
  it.each([
    [600, 100, 'more than the target earns nothing extra'],
    [480, 100, 'the target earns everything'],
    [432, 79.25, '90% of the target: 75 for the night, 92 for being 48 minutes short'],
    [288, 17, '60% of the target: 0 for the night, 68 for being 3h 12m short'],
    [240, 15, 'under 60% the night never goes below 0'],
  ])('[REC-001] %i minutes asleep of 480 earn %d points: %s', (asleepMin, expected) => {
    expect(points(history(30, { asleepMin }))).toBeCloseTo(expected);
  });

  it('[REC-001] is measured against the target, so always sleeping short never looks normal', () => {
    const short = history(30, { asleepMin: 360 }, () => ({ asleepMin: 360 }));

    expect(points(short)).toBeCloseTo(28.125);
  });

  it('[REC-001] uses the target the person set', () => {
    const seven = history(30, { asleepMin: 420 }, () => ({ asleepMin: 420 }));

    expect(points(seven, 420)).toBeCloseTo(100);
  });

  it('[REC-001] five hours short over the week costs half of the week part', () => {
    const days = history(30, {}, (ago) => (ago <= 6 ? { asleepMin: 430 } : {}));

    expect(points(days)).toBeCloseTo(87.5);
  });

  it('[REC-001] forgets a short night after 7 nights', () => {
    expect(points(history(30, {}, (ago) => (ago === 6 ? { asleepMin: 360 } : {})))).toBeCloseTo(95);
    expect(points(history(30, {}, (ago) => (ago === 7 ? { asleepMin: 360 } : {})))).toBeCloseTo(100);
  });

  it('[REC-001] a night that was not recorded is not a night without sleep', () => {
    expect(points(history(30, {}, (ago) => (ago === 3 ? { asleepMin: null } : {})))).toBeCloseTo(100);
  });
});

describe('the band', () => {
  it.each([
    [0, 'recover'],
    [44, 'recover'],
    [45, 'maintain'],
    [74, 'maintain'],
    [75, 'push'],
    [100, 'push'],
  ] as const)('[TODAY-002] a score of %i is %s', (shown, band) => {
    expect(bandFor(shown)).toBe(band);
  });

  it('[TODAY-002] always fits the number that is shown', () => {
    const seen = new Set<number>();
    for (let restingHr = 45; restingHr <= 65; restingHr++)
      for (let asleepMin = 240; asleepMin <= 480; asleepMin += 4) {
        const r = morning({ restingHr, asleepMin });
        seen.add(r.score!);
        expect([restingHr, asleepMin, r.band]).toEqual([
          restingHr,
          asleepMin,
          r.score! >= 75 ? 'push' : r.score! >= 45 ? 'maintain' : 'recover',
        ]);
      }
    // The mornings above include every score next to a limit.
    expect([44, 45, 74, 75].filter((n) => !seen.has(n))).toEqual([]);
  });
});
