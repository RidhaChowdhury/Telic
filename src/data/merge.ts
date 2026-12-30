import { addDays } from '@/domain/dates';
import { overnightHrvKey } from '@/domain/metrics';
import type { DailyTotal, RawHealthData, Sample } from '@/domain/types';

/**
 * Combines data from several sources.
 *
 * - HRV comes from one source only (see chooseHrv). Apple Health holds
 *   SDNN and Google Health RMSSD: different measures that must never share a
 *   baseline. The whole window is read again on every load, so the baseline and
 *   today always come from the same source.
 * - Resting HR samples are concatenated; the daily step averages them.
 * - Sleep is concatenated; buildNights() keeps the single best source per night,
 *   so a Fitbit night synced to Apple Health and read again from Google Health
 *   is not counted twice.
 * - Steps: each source already gives de-duplicated daily totals, so take the
 *   larger value per day rather than adding.
 * - Workouts: drop near-duplicates (same activity, start within 2 minutes).
 * - Body mass: concatenated and sorted; the newest reading wins.
 */
function maxPerDay(totals: readonly DailyTotal[]): DailyTotal[] {
  const byDay = new Map<string, number>();
  for (const t of totals) byDay.set(t.day, Math.max(byDay.get(t.day) ?? 0, t.value));
  return [...byDay].map(([day, value]) => ({ day, value }));
}

/** How far back to look when choosing between two HRV sources. */
const RECENT_DAYS = 14;

/**
 * Only overnight readings count, as in scoring. The source with more of the
 * last 14 nights wins, so a new wearable takes over once it has about a week,
 * which is also when it has a baseline. Ties go to more nights overall, then to
 * the later source: Google Health is only there because someone connected it.
 */
function chooseHrv(parts: readonly (readonly Sample[])[]): readonly Sample[] {
  const nights = parts.map((p) => new Set(p.flatMap((s) => (s.value > 0 ? (overnightHrvKey(s.at) ?? []) : []))));
  const newest = nights
    .flatMap((n) => [...n])
    .sort()
    .at(-1);
  if (!newest) return [];
  const since = addDays(newest, -(RECENT_DAYS - 1));
  let best = 0;
  const recent = nights.map((n) => [...n].filter((d) => d >= since).length);
  for (let i = 1; i < parts.length; i++) {
    const lead = recent[i]! - recent[best]! || nights[i]!.size - nights[best]!.size;
    if (lead >= 0) best = i;
  }
  return parts[best]!;
}

export function mergeRaw(parts: readonly RawHealthData[]): RawHealthData {
  const steps = maxPerDay(parts.flatMap((p) => p.steps));

  const workouts = parts
    .flatMap((p) => p.workouts)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .filter((w, i, all) => {
      const prev = all[i - 1];
      return !prev || prev.activity !== w.activity || Math.abs(w.start.getTime() - prev.start.getTime()) > 120_000;
    });

  return {
    hrv: chooseHrv(parts.map((p) => p.hrv)),
    restingHr: parts.flatMap((p) => p.restingHr),
    sleep: parts.flatMap((p) => p.sleep),
    steps,
    workouts,
    bodyMassKg: parts.flatMap((p) => p.bodyMassKg ?? []).sort((a, b) => a.at.getTime() - b.at.getTime()),
    // Food totals: same rule as steps, larger value per day, never added.
    dietaryKcal: maxPerDay(parts.flatMap((p) => p.dietaryKcal ?? [])),
    dietaryProteinG: maxPerDay(parts.flatMap((p) => p.dietaryProteinG ?? [])),
  };
}
