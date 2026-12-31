import { nightsIn } from '@/domain/baseline';
import { addDays, startOfDay } from '@/domain/dates';
import { scoreDay } from '@/domain/score';
import { DEFAULT_SETTINGS, type DayKey, type DayMetrics } from '@/domain/types';

/** An invented person. The clock is fixed: it is the morning of this day. */
export const TODAY: DayKey = '2026-12-16';
export const daysAgo = (n: number): DayKey => addDays(TODAY, -n);

/** What one night and its morning gave. Null: nothing was recorded. */
export interface Morning {
  hrv: number | null;
  restingHr: number | null;
  asleepMin: number | null;
}

/** Every night of the history, unless a test says otherwise: 50 ms, 55 bpm, 8 hours. */
export const USUAL: Morning = { hrv: 50, restingHr: 55, asleepMin: 480 };
export const NOTHING: Morning = { hrv: null, restingHr: null, asleepMin: null };

const day = (ago: number, m: Morning): DayMetrics => {
  const key = daysAgo(ago);
  const end = new Date(startOfDay(key).getTime() + 7 * 3_600_000);
  return {
    day: key,
    hrv: m.hrv,
    restingHr: m.restingHr,
    restingHrCarried: false,
    sleep:
      m.asleepMin === null
        ? null
        : {
            day: key,
            asleepMin: m.asleepMin,
            inBedMin: m.asleepMin,
            start: new Date(end.getTime() - m.asleepMin * 60_000),
            end,
            deepMin: 0,
            remMin: 0,
            awakeMin: 0,
            sourceName: 'Apple Watch',
          },
    steps: null,
    workouts: [],
    workoutMin: 0,
  };
};

/** `before(1)` is yesterday's morning, `before(count)` the oldest. Then this morning. */
export const history = (count: number, today: Partial<Morning> = {}, before: (ago: number) => Partial<Morning> = () => ({})) => [
  ...Array.from({ length: count }, (_, i) => day(count - i, { ...USUAL, ...before(count - i) })),
  day(0, { ...USUAL, ...today }),
];

export const settings = (sleepNeedMin = 480) => ({ ...DEFAULT_SETTINGS, sleepNeedMin });

export const score = (days: readonly DayMetrics[], sleepNeedMin?: number) => scoreDay(days, settings(sleepNeedMin));

/** This morning against 30 ordinary nights. */
export const morning = (today: Partial<Morning>) => score(history(30, today));

export { nightsIn };
