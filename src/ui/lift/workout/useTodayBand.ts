import { dayKey } from '@/domain/dates';
import type { Band } from '@/domain/types';
import { useHealth } from '@/state/HealthContext';

/** Today's call, read from the scores already worked out. Null without one: show no band colour then. */
export function useTodayBand(): Band | null {
  const { results } = useHealth();
  const today = dayKey(new Date());
  return results.find((r) => r.day === today)?.band ?? null;
}
