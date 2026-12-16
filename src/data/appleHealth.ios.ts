import {
  CategoryValueSleepAnalysis,
  WorkoutActivityType,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryStatisticsCollectionForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';

import { dayKey } from '@/domain/dates';
import type { DailyTotal, RawHealthData, Sample, SleepSegment, SleepStage, Workout } from '@/domain/types';

import type { DateRange, HealthSource } from './HealthSource';

const HRV = 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN';
const RHR = 'HKQuantityTypeIdentifierRestingHeartRate';
const STEPS = 'HKQuantityTypeIdentifierStepCount';
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
const WORKOUT = 'HKWorkoutTypeIdentifier';

const READ_TYPES = [HRV, RHR, STEPS, SLEEP, WORKOUT] as const;

const SLEEP_STAGE: Record<number, SleepStage> = {
  [CategoryValueSleepAnalysis.inBed]: 'inBed',
  [CategoryValueSleepAnalysis.asleepUnspecified]: 'asleep',
  [CategoryValueSleepAnalysis.awake]: 'awake',
  [CategoryValueSleepAnalysis.asleepCore]: 'core',
  [CategoryValueSleepAnalysis.asleepDeep]: 'deep',
  [CategoryValueSleepAnalysis.asleepREM]: 'rem',
};

/** "traditionalStrengthTraining" -> "Traditional strength training" */
function activityName(type: number): string {
  const raw = (WorkoutActivityType as unknown as Record<number, string>)[type] ?? 'workout';
  const spaced = raw
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function toMinutes(q: { quantity: number; unit: string } | undefined): number {
  if (!q) return 0;
  if (q.unit === 'min') return q.quantity;
  if (q.unit === 'hr') return q.quantity * 60;
  return q.quantity / 60; // HealthKit reports workout duration in seconds by default
}

export class AppleHealthSource implements HealthSource {
  readonly id = 'apple-health' as const;
  readonly label = 'Apple Health';

  async isAvailable(): Promise<boolean> {
    return isHealthDataAvailable();
  }

  async requestAccess(): Promise<boolean> {
    return requestAuthorization({ toRead: READ_TYPES });
  }

  async fetch({ start, end }: DateRange): Promise<RawHealthData> {
    const filter = { date: { startDate: start, endDate: end } };

    const [hrvRaw, rhrRaw, sleepRaw, stepsRaw, workoutsRaw] = await Promise.all([
      queryQuantitySamples(HRV, { limit: 0, ascending: true, unit: 'ms', filter }),
      queryQuantitySamples(RHR, { limit: 0, ascending: true, unit: 'count/min', filter }),
      queryCategorySamples(SLEEP, { limit: 0, ascending: true, filter }),
      // Statistics collections de-duplicate steps across iPhone, Watch and
      // synced apps, which summing raw samples would not.
      queryStatisticsCollectionForQuantity(STEPS, ['cumulativeSum'], start, { day: 1 }, { unit: 'count', filter }),
      queryWorkoutSamples({ limit: 0, ascending: true, filter }),
    ]);

    const toSample = (s: { startDate: Date; quantity: number; sourceRevision?: { source?: { name?: string } } }): Sample => ({
      at: s.startDate,
      value: s.quantity,
      sourceName: s.sourceRevision?.source?.name ?? 'Unknown',
    });

    const sleep: SleepSegment[] = sleepRaw.flatMap((s) => {
      const stage = SLEEP_STAGE[s.value as number];
      return stage
        ? [{ start: s.startDate, end: s.endDate, stage, sourceName: s.sourceRevision?.source?.name ?? 'Unknown' }]
        : [];
    });

    const steps: DailyTotal[] = stepsRaw.flatMap((r) =>
      r.startDate && r.sumQuantity ? [{ day: dayKey(r.startDate), value: Math.round(r.sumQuantity.quantity) }] : [],
    );

    const workouts: Workout[] = workoutsRaw.map((w) => ({
      start: w.startDate,
      end: w.endDate,
      activity: activityName(w.workoutActivityType),
      durationMin: toMinutes(w.duration),
      energyKcal: w.totalEnergyBurned?.quantity ?? null,
      sourceName: w.sourceRevision?.source?.name ?? 'Unknown',
    }));

    return { hrv: hrvRaw.map(toSample), restingHr: rhrRaw.map(toSample), sleep, steps, workouts };
  }
}
