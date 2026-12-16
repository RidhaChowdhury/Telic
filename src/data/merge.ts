import type { DailyTotal, RawHealthData } from '@/domain/types';

/**
 * Combines data from several sources.
 *
 * - HRV and resting HR samples are concatenated; the daily step averages them.
 * - Sleep is concatenated; buildNights() keeps the single best source per night,
 *   so a Fitbit night synced to Apple Health and read again from Google Health
 *   is not counted twice.
 * - Steps: each source already gives de-duplicated daily totals, so take the
 *   larger value per day rather than adding.
 * - Workouts: drop near-duplicates (same activity, start within 2 minutes).
 */
export function mergeRaw(parts: readonly RawHealthData[]): RawHealthData {
  const stepsByDay = new Map<string, number>();
  for (const t of parts.flatMap((p) => p.steps)) stepsByDay.set(t.day, Math.max(stepsByDay.get(t.day) ?? 0, t.value));
  const steps: DailyTotal[] = [...stepsByDay].map(([day, value]) => ({ day, value }));

  const workouts = parts
    .flatMap((p) => p.workouts)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .filter((w, i, all) => {
      const prev = all[i - 1];
      return !prev || prev.activity !== w.activity || Math.abs(w.start.getTime() - prev.start.getTime()) > 120_000;
    });

  return {
    hrv: parts.flatMap((p) => p.hrv),
    restingHr: parts.flatMap((p) => p.restingHr),
    sleep: parts.flatMap((p) => p.sleep),
    steps,
    workouts,
  };
}
