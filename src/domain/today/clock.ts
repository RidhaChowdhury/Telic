import { addDays, dayKey } from '../dates';
import type { DayKey } from '../types';
import { DAY_STARTS_HOUR } from './limits';

/** The day this moment belongs to on Today. Read off the clock, so it holds when the clocks change. */
export const todayKey = (now: Date): DayKey => (now.getHours() < DAY_STARTS_HOUR ? addDays(dayKey(now), -1) : dayKey(now));

export const clockMin = (d: Date): number => d.getHours() * 60 + d.getMinutes();

const DAY_MIN = 24 * 60;

/** How much later `a` is than `b` on the clock, the short way round: 00:10 is 30 minutes later than 23:40. */
export const laterBy = (a: number, b: number): number => ((((a - b + DAY_MIN / 2) % DAY_MIN) + DAY_MIN) % DAY_MIN) - DAY_MIN / 2;

export const apart = (a: number, b: number): number => Math.abs(laterBy(a, b));
