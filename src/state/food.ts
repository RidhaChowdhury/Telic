import type { LogState } from '@/data/logModel';
import type { FoodItem } from '@/domain/log';
import type { DayKey } from '@/domain/types';

export const foodOn = (s: Pick<LogState, 'food'>, day: DayKey) => s.food.filter((f) => f.day === day);

/** Distinct foods, most recently logged first. */
export function recentFoods(s: Pick<LogState, 'food'>, limit = 20): FoodItem[] {
  const seen = new Set<string>();
  const out: FoodItem[] = [];
  for (const e of [...s.food].sort((a, b) => b.at.localeCompare(a.at))) {
    if (seen.has(e.item.key)) continue;
    seen.add(e.item.key);
    out.push(e.item);
    if (out.length >= limit) break;
  }
  return out;
}
