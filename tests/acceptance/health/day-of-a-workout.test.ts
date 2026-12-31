/** @jest-environment ./tests/acceptance/health/houston-time.js */
import { appleHealth, onThisPhone, type Recorded } from './health';

/** SPORT-010, the day and the minutes. The phone is in Houston: 6 hours behind UTC in winter, 5 in summer. */
const read = async (recorded: Recorded) => {
  const health = appleHealth();
  health.workout(recorded);
  const { readHealthWorkouts } = onThisPhone(health, () =>
    jest.requireActual<typeof import('@/data/health/workouts.ios')>('@/data/health/workouts.ios'),
  );
  const [workout] = await readHealthWorkouts({
    start: new Date(Date.parse(recorded.start) - 86_400_000),
    end: new Date(Date.parse(recorded.end) + 86_400_000),
  });
  return workout!;
};

it('[SPORT-010] a workout from 11:30 PM to 12:20 AM is on the day it started, by the clock on the phone', async () => {
  const yoga = await read({ type: 'yoga', start: '2026-12-31T05:30:00.000Z', end: '2026-12-31T06:20:00.000Z' });
  expect(yoga.day).toBe('2026-12-30');
  expect(yoga.minutes).toBeCloseTo(50);
});

it('[SPORT-010] the night the clocks go back, 1:40 AM to the second 1:20 AM is 40 minutes', async () => {
  const run = await read({ type: 'running', start: '2026-11-01T06:40:00.000Z', end: '2026-11-01T07:20:00.000Z' });
  expect(run.day).toBe('2026-11-01');
  expect(run.minutes).toBeCloseTo(40);
});

it('[SPORT-010] the night the clocks go forward, 1:30 AM to 3:30 AM is 60 minutes', async () => {
  const run = await read({ type: 'running', start: '2026-03-08T07:30:00.000Z', end: '2026-03-08T08:30:00.000Z' });
  expect(run.day).toBe('2026-03-08');
  expect(run.minutes).toBeCloseTo(60);
});
