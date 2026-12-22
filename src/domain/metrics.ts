import { addDays, dayKey, daysBetween } from './dates';
import { buildNights } from './sleep';
import type { DayKey, DayMetrics, RawHealthData, Sample, Workout } from './types';

/**
 * HRV readings between 20:00 and 10:00 count toward the next morning.
 * Daytime HRV swings with activity, caffeine and posture; overnight readings
 * are the stable signal.
 */
export function overnightHrvKey(at: Date): DayKey | null {
  const h = at.getHours();
  if (h >= 20) return dayKey(new Date(at.getTime() + 12 * 3600_000));
  if (h < 10) return dayKey(at);
  return null;
}

function groupMean(samples: readonly Sample[], keyOf: (s: Sample) => DayKey | null): Map<DayKey, number> {
  const sums = new Map<DayKey, { sum: number; n: number }>();
  for (const s of samples) {
    if (!(s.value > 0)) continue;
    const k = keyOf(s);
    if (!k) continue;
    const acc = sums.get(k) ?? { sum: 0, n: 0 };
    acc.sum += s.value;
    acc.n += 1;
    sums.set(k, acc);
  }
  return new Map([...sums].map(([k, { sum, n }]) => [k, sum / n]));
}

/**
 * Log-mean (geometric mean) for HRV, since a single high reading should not
 * dominate the night.
 */
function groupGeoMean(samples: readonly Sample[], keyOf: (s: Sample) => DayKey | null): Map<DayKey, number> {
  const logged = samples.filter((s) => s.value > 0).map((s) => ({ ...s, value: Math.log(s.value) }));
  return new Map([...groupMean(logged, keyOf)].map(([k, v]) => [k, Math.exp(v)]));
}

/** One row per calendar day from `from` to `to`, with every input aligned. */
export function buildDailyMetrics(raw: RawHealthData, from: DayKey, to: DayKey): DayMetrics[] {
  const hrvByDay = groupGeoMean(raw.hrv, (s) => overnightHrvKey(s.at));
  const rhrByDay = groupMean(raw.restingHr, (s) => dayKey(s.at));
  const nights = buildNights(raw.sleep);
  const stepsByDay = new Map(raw.steps.map((t) => [t.day, t.value]));
  const workoutsByDay = new Map<DayKey, Workout[]>();
  for (const w of raw.workouts) {
    const k = dayKey(w.start);
    workoutsByDay.set(k, [...(workoutsByDay.get(k) ?? []), w]);
  }

  return daysBetween(from, to).map((day) => {
    // Apple writes resting HR once enough of the day has passed, so early in
    // the morning today's value is often missing. Carry yesterday's forward,
    // and say so in the UI.
    const todayRhr = rhrByDay.get(day);
    const yesterdayRhr = rhrByDay.get(addDays(day, -1));
    const workouts = workoutsByDay.get(day) ?? [];
    return {
      day,
      hrv: hrvByDay.get(day) ?? null,
      restingHr: todayRhr ?? yesterdayRhr ?? null,
      restingHrCarried: todayRhr === undefined && yesterdayRhr !== undefined,
      sleep: nights.get(day) ?? null,
      steps: stepsByDay.get(day) ?? null,
      workouts,
      workoutMin: workouts.reduce((a, w) => a + w.durationMin, 0),
    };
  });
}
