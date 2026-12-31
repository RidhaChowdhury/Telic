import {
  BiologicalSex,
  CategoryValueSleepAnalysis,
  currentAppSource,
  getBiologicalSexAsync,
  getDateOfBirthAsync,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryStatisticsCollectionForQuantity,
  requestAuthorization,
  type FilterForSamples,
} from '@kingstinct/react-native-healthkit';

import { dayKey } from '@/domain/dates';
import type { HealthCharacteristics } from '@/domain/onboarding';
import type { DailyTotal, RawHealthData, Sample, SleepSegment, SleepStage, Workout } from '@/domain/types';

import type { DateRange, HealthSource } from '../HealthSource';
import { HEIGHT, HRV, RESTING_HR, SLEEP, STEPS, TO_READ, TO_WRITE, WRITTEN } from './types.ios';
import { warnHealth, type HealthStep } from './warn';
import { readHealthWorkouts } from './workouts.ios';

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

/** "traditionalStrengthTraining" is "Traditional strength training" on screen. */
function inWords(activity: string): string {
  const spaced = activity.replace(/([A-Z])/g, ' $1').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** One query that fails, such as while the phone is locked, costs that input and not the whole reading. */
async function orEmpty<T>(step: HealthStep, query: Promise<readonly T[]>): Promise<readonly T[]> {
  try {
    return await query;
  } catch {
    warnHealth(step);
    return [];
  }
}

interface FromSource {
  readonly startDate: Date;
  readonly sourceRevision?: { readonly source?: { readonly name?: string } };
}
const sourceName = (s: FromSource) => s.sourceRevision?.source?.name ?? 'Unknown';
const toSample = (s: FromSource & { readonly quantity: number }): Sample => ({
  at: s.startDate,
  value: s.quantity,
  sourceName: sourceName(s),
});

/** Health gives an entry for every day, also for one without data. A day without data is left out, not 0. */
const byDay = (
  rows: readonly { readonly startDate?: Date; readonly sumQuantity?: { readonly quantity: number } }[],
): DailyTotal[] =>
  rows.flatMap(({ startDate, sumQuantity }) =>
    startDate && sumQuantity && sumQuantity.quantity > 0
      ? [{ day: dayKey(startDate), value: Math.round(sumQuantity.quantity) }]
      : [],
  );

/** Food that other apps logged. What Telic wrote is in the log already, and would count twice. */
function fromOtherApps(filter: FilterForSamples): FilterForSamples {
  try {
    return { ...filter, NOT: [{ sources: [currentAppSource()] }] };
  } catch {
    return filter;
  }
}

/**
 * Apple Health as a source of what the screens show. Health never says that reading was refused: a type the person turned
 * off looks the same as one without data. So both are missing here, and nothing claims to know which it is.
 */
export class AppleHealthSource implements HealthSource {
  readonly id = 'apple-health' as const;
  readonly label = 'Apple Health';

  async isAvailable(): Promise<boolean> {
    return isHealthDataAvailable();
  }

  /**
   * One sheet for reading and for saving. iOS can fail to keep the answers, seen right after a reinstall. Ask once more,
   * then carry on: each reading fails on its own, so an error here must not cost everything.
   */
  async requestAccess(): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      try {
        return await requestAuthorization({ toRead: TO_READ, toShare: TO_WRITE });
      } catch {
        warnHealth('asking for access');
      }
    }
    return false;
  }

  /** First run reads these instead of asking. Each one fails on its own. */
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
    const all = { limit: 0, ascending: true, filter } as const;
    const food = fromOtherApps(filter);

    const [hrv, restingHr, sleep, steps, workouts, weight, kcal, protein] = await Promise.all([
      orEmpty('reading HRV', queryQuantitySamples(HRV, { ...all, unit: 'ms' })),
      orEmpty('reading resting heart rate', queryQuantitySamples(RESTING_HR, { ...all, unit: 'count/min' })),
      orEmpty('reading sleep', queryCategorySamples(SLEEP, all)),
      // Health counts a step once when iPhone and Watch both saw it. Adding up the readings would not.
      orEmpty(
        'reading steps',
        queryStatisticsCollectionForQuantity(STEPS, ['cumulativeSum'], start, { day: 1 }, { unit: 'count', filter }),
      ),
      readHealthWorkouts({ start, end }),
      orEmpty('reading weight', queryQuantitySamples(WRITTEN.weight.type, { ...all, unit: 'kg' })),
      orEmpty(
        'reading food',
        queryStatisticsCollectionForQuantity(
          WRITTEN.energy.type,
          ['cumulativeSum'],
          start,
          { day: 1 },
          { unit: 'kcal', filter: food },
        ),
      ),
      orEmpty(
        'reading food',
        queryStatisticsCollectionForQuantity(
          WRITTEN.protein.type,
          ['cumulativeSum'],
          start,
          { day: 1 },
          { unit: 'g', filter: food },
        ),
      ),
    ]);

    return {
      hrv: hrv.map(toSample),
      restingHr: restingHr.map(toSample),
      sleep: sleep.flatMap((s): SleepSegment[] => {
        const stage = SLEEP_STAGE[s.value];
        return stage ? [{ start: s.startDate, end: s.endDate, stage, sourceName: sourceName(s) }] : [];
      }),
      steps: byDay(steps),
      workouts: workouts.map((w): Workout => ({
        id: w.id,
        start: new Date(w.start),
        end: new Date(w.end),
        activity: inWords(w.activity),
        durationMin: w.minutes,
        energyKcal: w.kcal,
        distanceKm: w.distanceKm,
        sourceName: w.source,
      })),
      bodyMassKg: weight.map(toSample),
      dietaryKcal: byDay(kcal),
      dietaryProteinG: byDay(protein),
    };
  }
}
