import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { mergeWorkouts } from '@/domain/health/oneSession';
import { healthWrites } from '@/state/health';
import { EMPTY_LOG, logReducer, pendingChanges, type LogAction } from '@/state/logStore';

import { AppleHealthSource } from '../appleHealth.ios';
import { readHealthWorkouts } from '../workouts.ios';

/** Nothing read from Apple Health goes to our server or into a log line. */

/** Numbers and names that are nowhere else, so finding one says where it came from. */
const SECRET = {
  hr: 171.25,
  hrv: 43.125,
  kg: 91.375,
  kcal: 777.5,
  km: 13.0625,
  uuid: 'health-uuid-7',
  source: 'Somebody’s Watch',
};
const mockSecret = SECRET;
const mockHealth = { broken: false };
const mockSample = (quantity: number) => ({
  uuid: mockSecret.uuid,
  quantity,
  value: 1,
  startDate: new Date('2026-12-16T07:00:30Z'),
  endDate: new Date('2026-12-16T08:00:00Z'),
  sourceRevision: { source: { name: mockSecret.source, bundleIdentifier: 'com.apple.health' } },
});
jest.mock('@kingstinct/react-native-healthkit', () => {
  const orFail = async <T>(value: T) => {
    if (mockHealth.broken) throw new Error(`Failed at ${Object.values(mockSecret).join(' ')}`);
    return value;
  };
  const byDay = () => ({ startDate: new Date('2026-12-16T00:00:00Z'), sumQuantity: { quantity: mockSecret.kcal } });
  return {
    WorkoutActivityType: { running: 37, 37: 'running' },
    CategoryValueSleepAnalysis: { asleepUnspecified: 1 },
    BiologicalSex: { notSet: 0, female: 1, male: 2 },
    AuthorizationStatus: { notDetermined: 0, sharingDenied: 1, sharingAuthorized: 2 },
    AuthorizationRequestStatus: { unnecessary: 2 },
    ComparisonPredicateOperator: { equalTo: 4 },
    isHealthDataAvailable: () => true,
    currentAppSource: () => ({ name: 'Telic', bundleIdentifier: 'app.telic' }),
    authorizationStatusFor: () => 2,
    getRequestStatusForAuthorization: () => orFail(2),
    requestAuthorization: () => orFail(true),
    getBiologicalSexAsync: () => orFail(1),
    getDateOfBirthAsync: () => orFail(new Date('1990-01-01')),
    queryCategorySamples: () => orFail([mockSample(1)]),
    queryStatisticsCollectionForQuantity: () => orFail([byDay()]),
    queryQuantitySamples: (type: string, { filter }: { filter?: { metadata?: unknown } } = {}) =>
      orFail(filter?.metadata ? [] : [mockSample(type.includes('BodyMass') ? mockSecret.kg : mockSecret.hrv)]),
    queryWorkoutSamples: ({ filter }: { filter?: { metadata?: unknown } }) =>
      orFail(
        filter?.metadata
          ? []
          : [
              {
                ...mockSample(0),
                workoutActivityType: 37,
                duration: { unit: 's', quantity: 3570 },
                totalDistance: { unit: 'meters', quantity: mockSecret.km * 1000 },
                totalEnergyBurned: { unit: 'kcal', quantity: mockSecret.kcal },
                getStatistic: () => orFail({ averageQuantity: { quantity: mockSecret.hr } }),
              },
            ],
      ),
    saveQuantitySample: () => orFail({ uuid: 'own' }),
    saveWorkoutSample: () => orFail({ uuid: 'own' }),
    deleteObjects: () => orFail(0),
  };
});
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
jest.mock('@/state/LogContext', () => ({}));
jest.mock('@/data/health/write', () => jest.requireActual('../write.ios'));
jest.mock('@/native/healthWorkout', () => jest.requireActual('@/native/healthWorkout.ios'));

const RANGE = { start: new Date('2026-12-15T00:00:00Z'), end: new Date('2026-12-17T00:00:00Z') };
const AT = '2026-12-16T12:00:00.000Z';
const leaks = (said: unknown) => Object.values(SECRET).filter((v) => JSON.stringify(said)?.includes(String(v)));

const lines: unknown[][] = [];
const realFetch = globalThis.fetch;
const sent = jest.fn();
beforeEach(async () => {
  lines.length = 0;
  sent.mockReset();
  await AsyncStorage.clear();
  globalThis.fetch = sent;
  for (const how of ['log', 'info', 'debug', 'warn', 'error'] as const)
    jest.spyOn(console, how).mockImplementation((...said: unknown[]) => {
      lines.push(said.map((x) => (x instanceof Error ? x.message : x)));
    });
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});

/** Reads everything Telic can read, and writes a day of food, water and one run that the Watch recorded too. */
async function aDay() {
  const source = new AppleHealthSource();
  await source.requestAccess();
  const characteristics = await source.readCharacteristics();
  const raw = await source.fetch(RANGE);
  const workouts = await readHealthWorkouts(RANGE);
  let log = EMPTY_LOG;
  const dispatch = (a: LogAction) => {
    log = logReducer(log, a, AT);
  };
  const writes = healthWrites({ current: () => log, putSession: (session) => dispatch({ type: 'session/put', session }) });
  await writes.seen(log);
  dispatch({ type: 'water/add', entry: { id: 'd', day: '2026-12-16', at: AT, ml: 250, vessel: null } });
  dispatch({
    type: 'session/put',
    session: {
      id: 'r',
      kind: 'run',
      title: 'Run',
      day: '2026-12-16',
      startedAt: '2026-12-16T07:00:00.000Z',
      endedAt: '2026-12-16T08:00:00.000Z',
      exercises: [],
      run: null,
      mobility: null,
      notes: '',
    },
  });
  await writes.seen(log);
  return { log, raw, workouts, characteristics, shown: mergeWorkouts(log.sessions, workouts) };
}

it('what was read is shown and is not in what is backed up', async () => {
  const { log, raw, shown } = await aDay();
  expect(leaks(raw)).not.toEqual([]);
  expect(shown).toMatchObject([{ id: 'r', avgHr: SECRET.hr, kcal: SECRET.kcal, distanceKm: SECRET.km }]);
  expect(log.sessions[0]!.health?.status).toBe('linked');
  expect(leaks(pendingChanges(log))).toEqual([]);
  expect(sent).not.toHaveBeenCalled();
  expect(leaks(lines)).toEqual([]);
});

it('what Apple says in an error is not in a log line', async () => {
  mockHealth.broken = true;
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
  const day = aDay();
  await jest.runAllTimersAsync();
  await day;
  jest.useRealTimers();
  mockHealth.broken = false;
  expect(lines.length).toBeGreaterThan(5);
  expect(leaks(lines)).toEqual([]);
  expect(sent).not.toHaveBeenCalled();
});

describe('the code that touches Health', () => {
  const src = join(__dirname, '../../..');
  const files = [
    ...readdirSync(join(src, 'data/health'))
      .filter((f) => f.endsWith('.ts'))
      .map((f) => `data/health/${f}`),
    'native/healthWorkout.ts',
    'native/healthWorkout.ios.ts',
    'state/health.ts',
  ];
  it.each(files)('%s has no way to the network, and logs only fixed words', (file) => {
    const code = readFileSync(join(src, file), 'utf8');
    expect(code).not.toMatch(/(?<!async )\bfetch\(|XMLHttpRequest|WebSocket|data\/api|\.\.\/api/);
    for (const [call] of code.matchAll(/console\.\w+\([^\n]*/g))
      expect(call).toMatch(/^console\.warn\((?:'[^']*'|`Apple Health: \$\{step\} failed`)\);$/);
  });
});
