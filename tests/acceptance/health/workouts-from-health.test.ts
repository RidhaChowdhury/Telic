import type { z } from 'zod';

import { HealthWorkout } from '@/contracts/entities/recovery';

import { appleHealth, appleName, EVERY_WORKOUT_TYPE, onThisPhone, type AppleHealth, type Recorded } from './health';

/**
 * SPORT-010: a workout that a Watch or another app put in Apple Health. From the app it uses:
 *
 * - `readHealthWorkouts({ start, end })` of `@/data/health/workouts.ios`: the workouts Apple Health has between two Dates, as
 *   the contract's HealthWorkout. `activity` is Apple's own name of the type, such as "climbing".
 * - `new AppleHealthSource().requestAccess()` of `@/data/health/appleHealth.ios`, which opens Apple's sheet.
 *
 * That it shows once beside a Telic session is in one-session.test.ts, and on which day in day-of-a-workout.test.ts.
 */
let health: AppleHealth;
beforeEach(() => {
  health = appleHealth();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const DAY = { start: new Date('2026-12-30T00:00:00.000Z'), end: new Date('2026-12-30T23:00:00.000Z') };
/** What the app gives, after the contract has looked at each one. */
const read = async (range = DAY): Promise<z.infer<typeof HealthWorkout>[]> => {
  const { readHealthWorkouts } = onThisPhone(health, () =>
    jest.requireActual<typeof import('@/data/health/workouts.ios')>('@/data/health/workouts.ios'),
  );
  return (await readHealthWorkouts(range)).map((w: unknown) => HealthWorkout.parse(w));
};

const RUN: Recorded = {
  type: 'running',
  start: '2026-12-30T17:00:00.000Z',
  end: '2026-12-30T17:42:00.000Z',
  kcal: 412,
  km: 8.2,
  heartRate: [120, 150, 180],
  source: 'Watch',
};

describe('a finished workout in Apple Health', () => {
  it('[SPORT-010] shows its type, time, energy, heart rate and distance', async () => {
    health.workout(RUN);
    const [run] = await read();
    expect(run).toMatchObject({
      activity: 'running',
      day: '2026-12-30',
      start: '2026-12-30T17:00:00.000Z',
      end: '2026-12-30T17:42:00.000Z',
      source: 'Watch',
    });
    expect(run!.minutes).toBeCloseTo(42);
    expect(run!.kcal).toBeCloseTo(412);
    expect(run!.avgHr).toBeCloseTo(150);
    expect(run!.distanceKm).toBeCloseTo(8.2);
  });

  it('[SPORT-010] appears once, whatever its type', async () => {
    EVERY_WORKOUT_TYPE.forEach((type, i) => {
      const start = DAY.start.getTime() + i * 15 * 60_000;
      health.workout({ type, start: new Date(start).toISOString(), end: new Date(start + 10 * 60_000).toISOString() });
    });
    const activities = (await read()).map((w) => w.activity);
    expect([...activities].sort()).toEqual([...EVERY_WORKOUT_TYPE].sort());
  });

  it('[SPORT-010] has the same id each time Health is read', async () => {
    health.workout(RUN);
    const [first] = await read();
    const [again] = await read();
    expect(again!.id).toBe(first!.id);
  });

  it('[SPORT-010] none is left out of a long history', async () => {
    const start = Date.parse('2024-12-31T12:00:00.000Z');
    for (let i = 0; i < 700; i += 1)
      health.workout({
        ...RUN,
        start: new Date(start + i * 86_400_000).toISOString(),
        end: new Date(start + i * 86_400_000 + 1_800_000).toISOString(),
      });
    expect(await read({ start: new Date('2024-12-30T00:00:00.000Z'), end: DAY.end })).toHaveLength(700);
  });

  it('[SPORT-010] a day without one gives none', async () => {
    expect(await read()).toEqual([]);
  });
});

describe('the distance', () => {
  it.each([
    ['cycling', 'distanceCycling', 32.5],
    ['swimming', 'distanceSwimming', 1.5],
    ['rowing', 'distanceRowing', 2],
  ] as const)('[SPORT-010] of %s is in kilometers', async (type, distance, km) => {
    health.workout({ ...RUN, type, distance, km });
    const [workout] = await read();
    expect(workout!.distanceKm).toBeCloseTo(km);
  });
});

describe('the heart rate', () => {
  it('[SPORT-010] is of the workout alone, not of the minutes around it', async () => {
    health.reading('heartRate', '2026-12-30T16:58:00.000Z', 60);
    health.workout(RUN);
    health.reading('heartRate', '2026-12-30T17:44:00.000Z', 62);
    const [run] = await read();
    expect(run!.avgHr).toBeCloseTo(150);
  });

  it("[SPORT-010] is one of the things Apple's sheet asks for", async () => {
    const { AppleHealthSource } = onThisPhone(health, () =>
      jest.requireActual<typeof import('@/data/health/appleHealth.ios')>('@/data/health/appleHealth.ios'),
    );
    await new AppleHealthSource().requestAccess();
    expect([...health.asked]).toEqual(expect.arrayContaining([appleName('workouts'), appleName('heartRate')]));
  });
});

describe('what Health does not have is missing, not 0', () => {
  it.each([
    ['energy', 'kcal', { ...RUN, kcal: undefined }],
    ['distance', 'distanceKm', { ...RUN, km: undefined }],
    ['heart rate', 'avgHr', { ...RUN, heartRate: undefined }],
  ] as const)('[SPORT-010] %s that was never recorded', async (_, field, recorded) => {
    health.workout(recorded);
    const [run] = await read();
    expect(run).toMatchObject({ activity: 'running', [field]: null });
  });

  it('[SPORT-010] heart rate that is not allowed, and the rest still shows', async () => {
    health.workout(RUN);
    health.allowOnly('workouts', 'activeEnergy', 'distanceWalkingRunning');
    const [run] = await read();
    expect(run!.avgHr).toBeNull();
    expect(run!.kcal).toBeCloseTo(412);
    expect(run!.distanceKm).toBeCloseTo(8.2);
  });

  it('[SPORT-010] heart rate that cannot be read right now, and the rest still shows', async () => {
    health.workout(RUN);
    health.cannotRead('heartRate');
    const [run] = await read();
    expect(run).toMatchObject({ activity: 'running', avgHr: null });
    expect(run!.kcal).toBeCloseTo(412);
  });

  it('[SPORT-010] workouts that are not allowed: none show, and nothing fails', async () => {
    health.workout(RUN);
    health.allowOnly('heartRate');
    expect(await read()).toEqual([]);
  });
});
