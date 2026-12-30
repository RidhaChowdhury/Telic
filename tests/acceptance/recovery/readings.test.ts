import { mergeRaw } from '@/data/merge';
import { startOfDay } from '@/domain/dates';
import { buildDailyMetrics } from '@/domain/metrics';
import { EMPTY_RAW, type Sample, type SleepSegment } from '@/domain/types';

import { daysAgo, score, TODAY } from './nights';

const at = (ago: number, time: string) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(startOfDay(daysAgo(ago)).getTime() + (h! * 60 + m!) * 60_000);
};
const reading = (ago: number, time: string, value: number, sourceName = 'Apple Watch'): Sample => ({
  at: at(ago, time),
  value,
  sourceName,
});
const nightsAgo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const metrics = (raw: Partial<typeof EMPTY_RAW>) => buildDailyMetrics({ ...EMPTY_RAW, ...raw }, daysAgo(30), TODAY);
const thisMorning = (raw: Partial<typeof EMPTY_RAW>) => metrics(raw).at(-1)!;

describe('which readings make a morning', () => {
  it('[REC-001] HRV is the geometric mean from 20:00 to 10:00, on both sides of midnight', () => {
    const hrv = [
      reading(1, '19:59', 200),
      reading(1, '20:01', 40),
      reading(1, '23:59', 90),
      reading(0, '00:01', 40),
      reading(0, '09:59', 90),
      reading(0, '10:01', 200),
    ];

    expect(thisMorning({ hrv }).hrv).toBeCloseTo(60);
  });

  it("[REC-001] resting heart rate is yesterday's until today's is written", () => {
    const yesterday = reading(1, '12:00', 58);

    expect(thisMorning({ restingHr: [yesterday] })).toMatchObject({ restingHr: 58, restingHrCarried: true });
    expect(thisMorning({ restingHr: [yesterday, reading(0, '06:30', 54)] })).toMatchObject({
      restingHr: 54,
      restingHrCarried: false,
    });
  });

  it('[REC-004] a resting heart rate from two days ago is missing, not carried again', () => {
    expect(thisMorning({ restingHr: [reading(2, '12:00', 58)] }).restingHr).toBeNull();
  });

  it('[REC-004] an HRV of 0 is a failed reading, so it is missing', () => {
    expect(thisMorning({ hrv: [reading(0, '03:00', 0)] }).hrv).toBeNull();
  });

  it('[REC-001] sleep is the minutes asleep of the night that ended this morning, counted once', () => {
    const part = (start: Date, end: Date, stage: SleepSegment['stage'], sourceName = 'Apple Watch'): SleepSegment => ({
      start,
      end,
      stage,
      sourceName,
    });
    const sleep = [
      part(at(1, '23:00'), at(0, '02:00'), 'core'),
      part(at(0, '02:00'), at(0, '02:30'), 'awake'),
      part(at(0, '02:30'), at(0, '07:00'), 'core'),
      // A second device in the same bed.
      part(at(1, '23:30'), at(0, '06:00'), 'asleep', 'Ring'),
    ];

    expect(thisMorning({ sleep }).sleep).toMatchObject({ day: TODAY, asleepMin: 450 });
  });
});

describe('two kinds of HRV', () => {
  // A Watch gives SDNN, here always 60 ms. A Fitbit gives RMSSD, here always 30 ms. Mixed, neither would be the usual.
  const watch = (nights: number[]) => nights.map((ago) => reading(ago, '03:00', 60));
  const fitbit = (nights: number[]) => nights.map((ago) => reading(ago, '03:00', 30, 'Google Health'));
  const hrv = (sdnn: Sample[], rmssd: Sample[]) =>
    score(
      metrics(
        mergeRaw([
          { ...EMPTY_RAW, hrv: sdnn },
          { ...EMPTY_RAW, hrv: rmssd },
        ]),
      ),
    ).components.hrv;

  it('[REC-010] a few Fitbit nights change nothing while the Watch has more of the last 14', () => {
    const both = hrv(watch(nightsAgo(0, 30)), fitbit(nightsAgo(0, 5)));

    expect(both).toMatchObject({ value: expect.closeTo(60), baseline: expect.closeTo(60) });
  });

  it('[REC-010] the Fitbit is used alone once it has more of the last 14, whatever is older', () => {
    const both = hrv(watch(nightsAgo(10, 30)), fitbit(nightsAgo(0, 9)));

    expect(both).toMatchObject({ value: expect.closeTo(30), baseline: expect.closeTo(30) });
  });

  it('[REC-010] a night on the other device is missing, not compared with the wrong usual', () => {
    const both = hrv(watch([0, ...nightsAgo(11, 13)]), fitbit(nightsAgo(1, 10)));

    expect(both).toMatchObject({ state: 'missing', value: null, weight: 0 });
  });

  it('[REC-010] with both on every night, one of them is used and never a mix', () => {
    const both = hrv(watch(nightsAgo(0, 30)), fitbit(nightsAgo(0, 30)));

    expect([30, 60]).toContain(Math.round(both.baseline!));
    expect(both.value).toBeCloseTo(both.baseline!);
  });
});
