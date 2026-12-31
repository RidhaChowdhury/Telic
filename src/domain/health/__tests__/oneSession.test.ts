import type { DayMetrics, Workout } from '@/domain/types';

import { alreadyRecorded, daysWithoutTelicSessions, mergeWorkouts, type LoggedSession } from '../oneSession';

const at = (time: string) => `2026-12-16T${time}:00.000Z`;
const session = (more: Partial<LoggedSession> = {}): LoggedSession => ({
  id: 's',
  kind: 'run',
  day: '2026-12-16',
  startedAt: at('07:00'),
  endedAt: at('08:00'),
  run: null,
  ...more,
});
const workout = (more: Partial<Workout> = {}): Workout => ({
  id: 'w',
  start: new Date(at('07:01')),
  end: new Date(at('08:00')),
  activity: 'Running',
  durationMin: 59,
  energyKcal: 400,
  distanceKm: 9,
  sourceName: 'Watch',
  ...more,
});
const day = (...workouts: Workout[]) =>
  ({ day: '2026-12-16', workouts, workoutMin: workouts.reduce((n, w) => n + w.durationMin, 0) }) as unknown as DayMetrics;

describe('the days without what Telic logged itself', () => {
  it('leaves a run out that Telic has too, with its minutes', () => {
    const other = workout({ id: 'x', activity: 'Climbing', durationMin: 30 });
    const [d] = daysWithoutTelicSessions([day(workout(), other)], [session()]);
    expect(d).toMatchObject({ workoutMin: 30, workouts: [{ id: 'x' }] });
  });
  it('gives the same day back when there is nothing to leave out', () => {
    const days = [day(workout())];
    expect(daysWithoutTelicSessions(days, [])[0]).toBe(days[0]);
  });
  it('keeps the workout of a session that is still open', () => {
    expect(daysWithoutTelicSessions([day(workout())], [session({ endedAt: null })])[0]!.workouts).toHaveLength(1);
  });
  it('leaves out its own copy by the id it has in Health, whatever its time says', () => {
    const copy = workout({ start: new Date(at('05:00')), end: new Date(at('05:10')), activity: 'Other' });
    const saved = session({ health: { workoutId: 'w', kcal: null } });
    expect(daysWithoutTelicSessions([day(copy)], [saved])[0]!.workouts).toEqual([]);
  });
  it('keeps a strength workout that covers half of a lift and no more', () => {
    const half = workout({ activity: 'Traditional strength training', start: new Date(at('07:30')) });
    expect(daysWithoutTelicSessions([day(half)], [session({ kind: 'lift' })])[0]!.workouts).toHaveLength(1);
  });
  it('finds a lift by most of its time, or by its day when it was brought in from another app', () => {
    const watch = workout({ activity: 'Traditional strength training', start: new Date(at('07:20')) });
    const lift = session({ kind: 'lift' });
    expect(daysWithoutTelicSessions([day(watch)], [lift])[0]!.workouts).toEqual([]);
    const late = { ...watch, start: new Date(at('17:00')), end: new Date(at('18:00')) };
    expect(daysWithoutTelicSessions([day(late)], [lift])[0]!.workouts).toHaveLength(1);
    expect(daysWithoutTelicSessions([day(late)], [{ ...lift, importKey: 'k' }])[0]!.workouts).toEqual([]);
  });
});

describe('a workout that something else recorded already', () => {
  const mine = { sportId: 'run', start: new Date(at('07:00')), end: new Date(at('08:00')) };
  const run = (id: string, start: string, activity = 'running') => ({
    id,
    activity,
    start: new Date(at(start)),
    end: new Date(at('08:00')),
  });
  it('is found by its type and its start, the closest first', () => {
    expect(alreadyRecorded(mine, [run('a', '07:02'), run('b', '07:01'), run('c', '07:00', 'climbing')])).toBe('b');
  });
  it('is not one that starts later or is another sport', () => {
    expect(alreadyRecorded(mine, [run('a', '07:03'), run('c', '07:00', 'climbing')])).toBeNull();
  });
  it('takes the one that covers most of a lift', () => {
    const strength = (id: string, start: string) => run(id, start, 'functionalStrengthTraining');
    expect(alreadyRecorded({ ...mine, sportId: 'lift' }, [strength('a', '07:20'), strength('b', '07:10')])).toBe('b');
  });
});

it('does not make up a number that neither has', () => {
  expect(mergeWorkouts([session()], [])).toMatchObject([{ kcal: null, avgHr: null, distanceKm: null, minutes: 60 }]);
});
