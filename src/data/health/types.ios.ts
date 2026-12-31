import { WorkoutActivityType, type QuantityTypeIdentifier } from '@kingstinct/react-native-healthkit';

import type { Amount } from '@/domain/health/writes';
import { APPLE_DISTANCES } from '@/domain/sports';

/** The names HealthKit uses, in one place, so that what is asked for, read and written cannot drift apart. */
export const HRV = 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN';
export const RESTING_HR = 'HKQuantityTypeIdentifierRestingHeartRate';
export const HEART_RATE = 'HKQuantityTypeIdentifierHeartRate';
export const ACTIVE_ENERGY = 'HKQuantityTypeIdentifierActiveEnergyBurned';
export const STEPS = 'HKQuantityTypeIdentifierStepCount';
export const HEIGHT = 'HKQuantityTypeIdentifierHeight';
export const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
export const WORKOUT = 'HKWorkoutTypeIdentifier';
export const SEX = 'HKCharacteristicTypeIdentifierBiologicalSex';
export const BIRTH = 'HKCharacteristicTypeIdentifierDateOfBirth';

/** What Telic writes for food, water and weight, with the unit the log keeps it in. */
export const WRITTEN = {
  energy: { type: 'HKQuantityTypeIdentifierDietaryEnergyConsumed', unit: 'kcal' },
  protein: { type: 'HKQuantityTypeIdentifierDietaryProtein', unit: 'g' },
  carbs: { type: 'HKQuantityTypeIdentifierDietaryCarbohydrates', unit: 'g' },
  fat: { type: 'HKQuantityTypeIdentifierDietaryFatTotal', unit: 'g' },
  water: { type: 'HKQuantityTypeIdentifierDietaryWater', unit: 'mL' },
  weight: { type: 'HKQuantityTypeIdentifierBodyMass', unit: 'kg' },
} as const satisfies Record<Amount, { type: QuantityTypeIdentifier; unit: string }>;
const WRITTEN_TYPES = Object.values(WRITTEN).map((w) => w.type);

export const distanceType = (name: string) => `HKQuantityTypeIdentifier${name}` as QuantityTypeIdentifier;

/** Read too: what Telic wrote has to be found again before it is changed, taken out or written once more. */
export const TO_READ = [
  HRV,
  RESTING_HR,
  HEART_RATE,
  STEPS,
  SLEEP,
  WORKOUT,
  ACTIVE_ENERGY,
  ...APPLE_DISTANCES.map(distanceType),
  HEIGHT,
  ...WRITTEN_TYPES,
  SEX,
  BIRTH,
] as const;
export const TO_WRITE = [WORKOUT, ACTIVE_ENERGY, ...WRITTEN_TYPES] as const;

/** "climbing". A type a newer iPhone knows and the library does not is `other`. */
export const activityName = (type: number): string =>
  (WorkoutActivityType as unknown as Readonly<Record<number, string | undefined>>)[type] ?? 'other';
