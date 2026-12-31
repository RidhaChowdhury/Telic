import {
  AuthorizationRequestStatus,
  AuthorizationStatus,
  authorizationStatusFor,
  ComparisonPredicateOperator,
  currentAppSource,
  deleteObjects,
  getRequestStatusForAuthorization,
  isHealthDataAvailable,
  queryWorkoutSamples,
  requestAuthorization,
  saveWorkoutSample,
  WorkoutActivityType,
  type WorkoutProxyTyped,
} from '@kingstinct/react-native-healthkit';

import { alreadyRecorded, SAME_START_MS } from '@/domain/health/oneSession';
import type { HealthLink } from '@/domain/log';
import { appleTypesOf } from '@/domain/sports';

import type { WorkoutToSave } from './healthWorkout';

const WORKOUT = 'HKWorkoutTypeIdentifier';
const ACTIVE_ENERGY = 'HKQuantityTypeIdentifierActiveEnergyBurned';
/** The metadata key Apple documents for an app's own id of a sample (HKMetadataKeyExternalUUID). */
const SESSION_KEY = 'HKExternalUUID';

const ACCESS = { toShare: [WORKOUT, ACTIVE_ENERGY], toRead: [WORKOUT] } as const;

const TYPES = WorkoutActivityType as unknown as Readonly<Record<string, WorkoutActivityType> & Record<number, string>>;

/** Asks the first time only. True when Telic may write workouts. */
async function mayWrite(): Promise<boolean> {
  const status = await getRequestStatusForAuthorization(ACCESS);
  if (status !== AuthorizationRequestStatus.unnecessary) await requestAuthorization(ACCESS);
  return authorizationStatusFor(WORKOUT) === AuthorizationStatus.sharingAuthorized;
}

const wroteAs = (id: string) => ({
  metadata: { withMetadataKey: SESSION_KEY, operatorType: ComparisonPredicateOperator.equalTo, value: id },
});
const sameTime = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) < 1000;

async function write(w: WorkoutToSave): Promise<HealthLink> {
  const { id, start, end, kcal, sportId = 'lift', distanceKm = null } = w;
  if (!isHealthDataAvailable()) return { status: 'failed', workoutId: null, kcal };
  if (!(await mayWrite())) return { status: 'declined', workoutId: null, kcal };
  const type = TYPES[appleTypesOf(sportId)[0]] ?? WorkoutActivityType.other;

  // Saved by an earlier run that was cut short before the app stored the result, or changed since.
  const mine = await queryWorkoutSamples({ limit: 0, filter: wroteAs(id) });
  const isRight = (x: WorkoutProxyTyped) =>
    x.workoutActivityType === type &&
    sameTime(x.startDate, start) &&
    sameTime(x.endDate, end) &&
    Math.abs((x.totalDistance?.quantity ?? 0) - (distanceKm ?? 0) * 1000) < 1;
  if (mine[0]) {
    if (mine.length === 1 && isRight(mine[0])) return { status: 'saved', workoutId: mine[0].uuid, kcal };
    // A workout in Health cannot be changed, so the old one goes first. One that stays is better than two.
    if ((await deleteObjects(WORKOUT, wroteAs(id))) < mine.length) return { status: 'saved', workoutId: mine[0].uuid, kcal };
  } else {
    const early = new Date(start.getTime() - SAME_START_MS);
    const nearby = await queryWorkoutSamples({ limit: 0, filter: { date: { startDate: early, endDate: end } } });
    // Telic's own nearby is another session, such as one finished by mistake. No Watch recorded that.
    const telic = currentAppSource().bundleIdentifier;
    const others = nearby
      .filter((o) => o.sourceRevision?.source?.bundleIdentifier !== telic)
      .map((o) => ({
        id: o.uuid,
        start: o.startDate,
        end: o.endDate,
        activity: TYPES[o.workoutActivityType] ?? 'other',
      }));
    // Without its id: a session is backed up, and nothing read from Health goes with it. The rule finds it again.
    if (alreadyRecorded({ sportId, start, end }, others)) return { status: 'linked', workoutId: null, kcal };
  }

  const totals = {
    ...(kcal === null ? {} : { energyBurned: kcal }),
    ...(distanceKm === null ? {} : { distance: distanceKm * 1000 }),
  };
  const saved = await saveWorkoutSample(type, [], start, end, totals, { [SESSION_KEY]: id });
  return { status: 'saved', workoutId: saved.uuid, kcal };
}

async function isThere(id: string): Promise<boolean | null> {
  // Never asked, so nothing was ever written, and HealthKit would refuse even to look.
  if (!isHealthDataAvailable() || authorizationStatusFor(WORKOUT) === AuthorizationStatus.notDetermined) return false;
  // With reading off too, Health says "nothing" about what is there. So nobody knows until saving is allowed again.
  if (authorizationStatusFor(WORKOUT) !== AuthorizationStatus.sharingAuthorized) return null;
  return (await queryWorkoutSamples({ limit: 1, filter: wroteAs(id) })).length > 0;
}

async function remove(id: string): Promise<boolean> {
  const there = await isThere(id);
  if (there) await deleteObjects(WORKOUT, wroteAs(id));
  return there !== null;
}

/** One at a time for each session. Two at once would both look before either has written. */
const running = new Map<string, Promise<unknown>>();
function inTurn<T, F>(id: string, step: () => Promise<T>, failed: F): Promise<T | F> {
  const run = (running.get(id) ?? Promise.resolve()).then(step).catch(() => {
    // Without the error: nothing read from Health may reach a log line.
    console.warn('Apple Health: saving the workout failed');
    return failed;
  });
  running.set(id, run);
  void run.then(() => running.get(id) === run && running.delete(id));
  return run;
}

export const saveWorkoutToHealth = (w: WorkoutToSave): Promise<HealthLink> =>
  inTurn(w.id, () => write(w), { status: 'failed', workoutId: null, kcal: w.kcal });

export const isWorkoutInHealth = (id: string): Promise<boolean | null> => inTurn(id, () => isThere(id), null);

export const removeWorkoutFromHealth = (id: string): Promise<boolean> => inTurn(id, () => remove(id), false);
