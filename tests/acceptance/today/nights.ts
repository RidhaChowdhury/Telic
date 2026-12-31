import { addDays } from '@/domain/dates';
import { buildDailyMetrics } from '@/domain/metrics';
import { EMPTY_RAW, type DayKey, type SleepSegment } from '@/domain/types';

import { at, minuteOf } from './day';

/** An invented night: when it began, when it ended or how long the sleep was, and the minutes awake in the middle of it. */
export type Slept = { readonly bed: string; readonly awakeMin: number } & (
  { readonly up: string } | { readonly asleepMin: number }
);
export const NO_SLEEP = 'no sleep' as const;
const ORDINARY: Slept = { bed: '22:50', up: '06:47', awakeMin: 10 };
const MINUTE = 60_000;

/** The night that ended on this morning, as Apple Health gives it: asleep, awake, asleep. */
function segments(morning: DayKey, slept: Slept): SleepSegment[] {
  const start = at(slept.bed, minuteOf(slept.bed) >= 12 * 60 ? addDays(morning, -1) : morning);
  const end = 'up' in slept ? at(slept.up, morning) : new Date(start.getTime() + (slept.asleepMin + slept.awakeMin) * MINUTE);
  const awake = new Date(start.getTime() + 120 * MINUTE);
  const again = new Date(awake.getTime() + slept.awakeMin * MINUTE);
  const part = (from: Date, to: Date, stage: SleepSegment['stage']) => ({
    start: from,
    end: to,
    stage,
    sourceName: 'Apple Watch',
  });
  const parts = [part(start, awake, 'asleep'), part(awake, again, 'awake'), part(again, end, 'asleep')];
  return parts.filter((p) => p.end > p.start);
}

/** So many mornings, then this one with the last night. `before(1)` is the night before the last one. */
export function nights(
  morning: DayKey,
  last: Slept | typeof NO_SLEEP,
  count = 30,
  before: (ago: number) => Slept = () => ORDINARY,
) {
  const earlier = Array.from({ length: count }, (_, i) => segments(addDays(morning, -(i + 1)), before(i + 1))).flat();
  const sleep = last === NO_SLEEP ? earlier : [...earlier, ...segments(morning, last)];
  return buildDailyMetrics({ ...EMPTY_RAW, sleep }, addDays(morning, -count), morning);
}
