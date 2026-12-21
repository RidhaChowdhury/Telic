import {
  BiologicalSex,
  CategoryValueSleepAnalysis,
  getBiologicalSexAsync,
  getDateOfBirthAsync,
  WorkoutActivityType,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryStatisticsCollectionForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';

import { dayKey } from '@/domain/dates';
import type { HealthCharacteristics } from '@/domain/onboarding';
import type { DailyTotal, RawHealthData, Sample, SleepSegment, SleepStage, Workout } from '@/domain/types';

import type { DateRange, HealthSource } from './HealthSource';

const HRV = 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN';
const RHR = 'HKQuantityTypeIdentifierRestingHeartRate';
const STEPS = 'HKQuantityTypeIdentifierStepCount';
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
const WORKOUT = 'HKWorkoutTypeIdentifier';
const BODY_MASS = 'HKQuantityTypeIdentifierBodyMass';
const DIET_KCAL = 'HKQuantityTypeIdentifierDietaryEnergyConsumed';
const DIET_PROTEIN = 'HKQuantityTypeIdentifierDietaryProtein';
const HEIGHT = 'HKQuantityTypeIdentifierHeight';
const SEX = 'HKCharacteristicTypeIdentifierBiologicalSex';
const BIRTH = 'HKCharacteristicTypeIdentifierDateOfBirth';

const READ_TYPES = [HRV, RHR, STEPS, SLEEP, WORKOUT, BODY_MASS, DIET_KCAL, DIET_PROTEIN, HEIGHT, SEX, BIRTH] as const;

/** Long enough for Apple's sheet to finish closing before it opens again. */
const RETRY_MS = 1500;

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

function toKm(q: { quantity: number; unit: string } | undefined): number | null {
  if (!q) return null;
  if (q.unit === 'km') return q.quantity;
  if (q.unit === 'mi') return q.quantity * 1.609344;
  // The library reports workout distance with unit "meters" (WorkoutProxy.swift).
  if (q.unit === 'm' || q.unit === 'meters') return q.quantity / 1000;
  return null;
}

/**
 * One failed HealthKit query (e.g. the health database is locked, or one type errors)
 * should cost that input, not the whole fetch. The score already drops missing parts.
 */
async function orEmpty<T>(label: string, query: Promise<readonly T[]>): Promise<readonly T[]> {
  try {
    return await query;
  } catch (error) {
    console.warn(`Apple Health: ${label} query failed`, error);
    return [];
  }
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

  /**
   * iOS can fail to save the answers (seen right after a reinstall: "Missing
   * authorization record"). Ask once more, then carry on: each read below fails
   * on its own, so an error here must not cost everything.
   */
  async requestAccess(): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      try {
        return await requestAuthorization({ toRead: READ_TYPES });
      } catch (error) {
        console.warn('Apple Health: asking for access failed', error);
      }
    }
    return false;
  }

  /** Onboarding reads these instead of asking. Each one fails on its own (HealthKit hides read denials). */
  async readCharacteristics(): Promise<HealthCharacteristics> {
    const [sex, birth, height] = await Promise.all([
      getBiologicalSexAsync().catch(() => BiologicalSex.notSet),
      getDateOfBirthAsync().catch(() => undefined),
      queryQuantitySamples(HEIGHT, { limit: 1, ascending: false, unit: 'cm' }).catch(() => []),
    ]);
    return {
      sex: sex === BiologicalSex.male ? 'male' : sex === BiologicalSex.female ? 'female' : null,
      birthYear: birth ? birth.getFullYear() : null,
      heightCm: height[0]?.quantity ?? null,
    };
  }

  async fetch({ start, end }: DateRange): Promise<RawHealthData> {
    const filter = { date: { startDate: start, endDate: end } };

    const [hrvRaw, rhrRaw, sleepRaw, stepsRaw, workoutsRaw, massRaw, kcalRaw, proteinRaw] = await Promise.all([
      orEmpty('HRV', queryQuantitySamples(HRV, { limit: 0, ascending: true, unit: 'ms', filter })),
      orEmpty('resting HR', queryQuantitySamples(RHR, { limit: 0, ascending: true, unit: 'count/min', filter })),
      orEmpty('sleep', queryCategorySamples(SLEEP, { limit: 0, ascending: true, filter })),
      // Statistics collections de-duplicate steps across iPhone, Watch and
      // synced apps, which summing raw samples would not.
      orEmpty(
        'steps',
        queryStatisticsCollectionForQuantity(STEPS, ['cumulativeSum'], start, { day: 1 }, { unit: 'count', filter }),
      ),
      orEmpty('workouts', queryWorkoutSamples({ limit: 0, ascending: true, filter })),
      orEmpty('body mass', queryQuantitySamples(BODY_MASS, { limit: 0, ascending: true, unit: 'kg', filter })),
      // Food logged in other apps: daily sums, de-duplicated by HealthKit like steps.
      orEmpty(
        'dietary energy',
        queryStatisticsCollectionForQuantity(DIET_KCAL, ['cumulativeSum'], start, { day: 1 }, { unit: 'kcal', filter }),
      ),
      orEmpty(
        'dietary protein',
        queryStatisticsCollectionForQuantity(DIET_PROTEIN, ['cumulativeSum'], start, { day: 1 }, { unit: 'g', filter }),
      ),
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

    type Stat = { startDate?: Date; sumQuantity?: { quantity: number } };
    const daily = (rows: readonly Stat[]): DailyTotal[] =>
      rows.flatMap((r) =>
        r.startDate && r.sumQuantity && r.sumQuantity.quantity > 0
          ? [{ day: dayKey(r.startDate), value: Math.round(r.sumQuantity.quantity) }]
          : [],
      );
    const steps = daily(stepsRaw);

    // The HealthKit id lets Today drop the Health copy of a Telic session (see withoutOwnWorkouts).
    const workouts: Workout[] = workoutsRaw.map((w) => ({
      id: w.uuid,
      start: w.startDate,
      end: w.endDate,
      activity: activityName(w.workoutActivityType),
      durationMin: toMinutes(w.duration),
      energyKcal: w.totalEnergyBurned?.quantity ?? null,
      distanceKm: toKm(w.totalDistance),
      sourceName: w.sourceRevision?.source?.name ?? 'Unknown',
    }));

    return {
      hrv: hrvRaw.map(toSample),
      restingHr: rhrRaw.map(toSample),
      sleep,
      steps,
      workouts,
      bodyMassKg: massRaw.map(toSample),
      dietaryKcal: daily(kcalRaw),
      dietaryProteinG: daily(proteinRaw),
    };
  }
}
