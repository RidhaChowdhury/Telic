import { addDays, startOfDay } from '../dates';
import type { DayKey, RawHealthData, Sample, SleepSegment } from '../types';

/** Local Date for `day` at `hh:mm`. Tests run with TZ=UTC (see jest.config.js). */
export const at = (day: DayKey, hh: number, mm = 0) => {
  const d = startOfDay(day);
  d.setHours(hh, mm, 0, 0);
  return d;
};

export const sample = (day: DayKey, hh: number, value: number, sourceName = 'Apple Watch'): Sample => ({
  at: at(day, hh),
  value,
  sourceName,
});

/** A night that starts the evening before `wakeDay` and ends on it. */
export const night = (wakeDay: DayKey, bedH: number, wakeH: number, sourceName = 'Apple Watch'): SleepSegment => ({
  start: at(addDays(wakeDay, -1), bedH),
  end: at(wakeDay, wakeH),
  stage: 'asleep',
  sourceName,
});

/**
 * `days` of steady data ending on `lastDay`: HRV 50 ms at 03:00, RHR 55 bpm,
 * 8h sleep 23:00-07:00. Callers override the last day to test reactions.
 */
export function steadyRaw(lastDay: DayKey, days: number): RawHealthData {
  const hrv: Sample[] = [];
  const restingHr: Sample[] = [];
  const sleep: SleepSegment[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(lastDay, -i);
    // Small deterministic wobble so the baseline has a realistic spread.
    const wobble = ((i * 7) % 5) - 2;
    hrv.push(sample(d, 3, 50 + wobble));
    restingHr.push(sample(d, 12, 55 + Math.sign(wobble)));
    sleep.push(night(d, 23, 7));
  }
  return { hrv, restingHr, sleep, steps: [], workouts: [] };
}
