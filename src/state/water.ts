import type { LogState, WaterEntry } from '@/data/logModel';
import { dayKey } from '@/domain/dates';
import type { DayKey } from '@/domain/types';

/** Everything drunk on a day, in milliliters. Every screen reads this one. */
export const waterOn = (s: Pick<LogState, 'water'>, day: DayKey) =>
  s.water.reduce((sum, w) => (w.day === day ? sum + w.ml : sum), 0);
/** The drink added last on a day. Undo takes this one away. */
export const lastDrinkOn = (s: Pick<LogState, 'water'>, day: DayKey) => s.water.filter((w) => w.day === day).at(-1) ?? null;
/** A drink taken now, on the day it is where the person is. */
export const drinkAt = (now: Date, ml: number, id: string): WaterEntry => ({
  id,
  day: dayKey(now),
  at: now.toISOString(),
  ml,
  vessel: null,
});
