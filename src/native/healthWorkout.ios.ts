import {
  AuthorizationRequestStatus,
  AuthorizationStatus,
  authorizationStatusFor,
  ComparisonPredicateOperator,
  getRequestStatusForAuthorization,
  isHealthDataAvailable,
  queryWorkoutSamples,
  requestAuthorization,
  saveWorkoutSample,
  WorkoutActivityType,
} from '@kingstinct/react-native-healthkit';

import type { HealthLink } from '@/domain/log';
import { findRecorded, type TimedWorkout } from '@/domain/lifting/summary';

import type { WorkoutToSave } from './healthWorkout';

const WORKOUT = 'HKWorkoutTypeIdentifier';
const ACTIVE_ENERGY = 'HKQuantityTypeIdentifierActiveEnergyBurned';
/** The metadata key Apple documents for an app's own id of a sample (HKMetadataKeyExternalUUID). */
const SESSION_KEY = 'HKExternalUUID';

const ACCESS = { toShare: [WORKOUT, ACTIVE_ENERGY], toRead: [WORKOUT] } as const;

/** The summary is still sliding in when it asks. Apple's sheet opens after that, or screen readers can find nothing in it. */
const SETTLE_MS = 1000;

const STRENGTH = new Set<number>([WorkoutActivityType.traditionalStrengthTraining, WorkoutActivityType.functionalStrengthTraining]);

/** Asks the first time only. True when Telic may write workouts. */
async function mayWrite(): Promise<boolean> {
  const status = await getRequestStatusForAuthorization(ACCESS);
  if (status !== AuthorizationRequestStatus.unnecessary) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    await requestAuthorization(ACCESS);
  }
  return authorizationStatusFor(WORKOUT) === AuthorizationStatus.sharingAuthorized;
}

async function write(w: WorkoutToSave): Promise<HealthLink> {
  if (!isHealthDataAvailable()) return { status: 'failed', workoutId: null, kcal: w.kcal };
  if (!(await mayWrite())) return { status: 'declined', workoutId: null, kcal: w.kcal };

  // Already saved by an earlier run that was cut short before the app stored the result.
  const mine = await queryWorkoutSamples({
    limit: 1,
    filter: { metadata: { withMetadataKey: SESSION_KEY, operatorType: ComparisonPredicateOperator.equalTo, value: w.id } },
  });
  if (mine[0]) return { status: 'saved', workoutId: mine[0].uuid, kcal: w.kcal };

  const nearby = await queryWorkoutSamples({ limit: 0, filter: { date: { startDate: w.start, endDate: w.end } } });
  const others: TimedWorkout[] = nearby.map((o) => ({
    id: o.uuid,
    start: o.startDate,
    end: o.endDate,
    strength: STRENGTH.has(o.workoutActivityType),
  }));
  const recorded = findRecorded(w, others);
  if (recorded) return { status: 'linked', workoutId: recorded.id, kcal: w.kcal };

  const saved = await saveWorkoutSample(
    WorkoutActivityType.traditionalStrengthTraining,
    [],
    w.start,
    w.end,
    w.kcal === null ? undefined : { energyBurned: w.kcal },
    { [SESSION_KEY]: w.id },
  );
  return { status: 'saved', workoutId: saved.uuid, kcal: w.kcal };
}

/** React runs effects twice in development: the second call waits for the first instead of saving again. */
const running = new Map<string, Promise<HealthLink>>();

export function saveWorkoutToHealth(w: WorkoutToSave): Promise<HealthLink> {
  const open = running.get(w.id);
  if (open) return open;
  const run = write(w)
    .catch((error): HealthLink => {
      console.warn('Apple Health: saving the workout failed', error);
      return { status: 'failed', workoutId: null, kcal: w.kcal };
    })
    .finally(() => running.delete(w.id));
  running.set(w.id, run);
  return run;
}
