import { queryWorkoutSamples, type WorkoutProxyTyped } from '@kingstinct/react-native-healthkit';
import type { z } from 'zod';

import type { HealthWorkout as HealthWorkoutShape } from '@/contracts/entities/recovery';
import { dayKey } from '@/domain/dates';
import { appleDistanceOf } from '@/domain/sports';

import type { DateRange } from '../HealthSource';
import { ACTIVE_ENERGY, activityName, distanceType, HEART_RATE } from './types.ios';
import { warnHealth } from './warn';

type HealthWorkout = z.infer<typeof HealthWorkoutShape>;

/** Missing, not 0: a Watch that recorded no energy or distance can still say 0. */
const more = (n: number | undefined) => (n !== undefined && n > 0 ? n : null);

/** One number of a workout. What is not allowed or cannot be read now costs that number, not the workout. */
async function part(read: () => Promise<number | undefined>): Promise<number | null> {
  try {
    return more(await read());
  } catch {
    return null;
  }
}

async function energyOf(w: WorkoutProxyTyped): Promise<number | null> {
  const total = w.totalEnergyBurned;
  return (
    more(total?.unit === 'kcal' ? total.quantity : undefined) ??
    part(async () => (await w.getStatistic(ACTIVE_ENERGY, 'kcal'))?.sumQuantity?.quantity)
  );
}

async function distanceOf(w: WorkoutProxyTyped, activity: string): Promise<number | null> {
  // The library names this unit "meters". Apple fills it in for running, cycling and swimming, not for newer kinds such as
  // rowing: those are in the workout's statistics alone.
  const total = more(w.totalDistance?.quantity);
  if (total !== null) return total / 1000;
  const kind = appleDistanceOf(activity);
  if (kind === null) return null;
  return part(async () => (await w.getStatistic(distanceType(kind), 'km'))?.sumQuantity?.quantity);
}

/** Every finished workout in Apple Health that touches this time, whatever its type and whichever app or Watch saved it. */
export async function readHealthWorkouts({ start, end }: DateRange): Promise<HealthWorkout[]> {
  let found: readonly WorkoutProxyTyped[];
  try {
    found = await queryWorkoutSamples({ limit: 0, ascending: true, filter: { date: { startDate: start, endDate: end } } });
  } catch {
    warnHealth('reading workouts');
    return [];
  }
  return Promise.all(
    found.map(async (w) => {
      const activity = activityName(w.workoutActivityType);
      const [kcal, distanceKm, avgHr] = await Promise.all([
        energyOf(w),
        distanceOf(w, activity),
        part(async () => (await w.getStatistic(HEART_RATE, 'count/min'))?.averageQuantity?.quantity),
      ]);
      return {
        id: w.uuid,
        day: dayKey(w.startDate),
        start: w.startDate.toISOString(),
        end: w.endDate.toISOString(),
        activity,
        // Without the pauses, as the Watch counts it. Apple gives it in seconds.
        minutes: w.duration.quantity / 60,
        kcal,
        distanceKm,
        avgHr,
        source: w.sourceRevision?.source?.name ?? 'Unknown',
      };
    }),
  );
}
