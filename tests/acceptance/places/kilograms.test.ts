import { checkBody } from '@/contracts/records';
import { formatSets } from '@/domain/lifting';
import { loadable, platesAt, trainAt, unitAt } from '@/domain/places';

import { doSets, finish, lb, lift, plan, routine, startRoutine, work, workout } from '../lifting/workout';
import { added, at, BENCH, cableTower, CABLE_FLY, HAMMER_CURL, KILO_HALL, place, PULL_UP } from './gym';

/** GYM-007: somebody who logs in pounds, at a place whose plates are marked in kilograms. */
const LAST_WEEK = finish(
  doSets(workout([lift('Bench', [work({ weightKg: lb(205) }), work({ weightKg: lb(207.5) })])], { id: 'last-week' }), 2),
);
const upper = routine([plan('Bench', 2)]);

describe('a workout at a place in kilograms', () => {
  it('[GYM-007] shows kilograms, also to somebody who uses pounds elsewhere', () => {
    expect([unitAt(KILO_HALL, 'lb'), unitAt(KILO_HALL, 'kg')]).toEqual(['kg', 'kg']);
    expect(loadable({ weight: 205, unit: 'lb' }, BENCH, KILO_HALL)).toEqual({ weight: 92.5, unit: 'kg' });
  });

  it('[GYM-007] has weights that its plates can make', () => {
    const today = trainAt(startRoutine(upper, [LAST_WEEK]), KILO_HALL, 'lb');
    const weights = today.exercises[0]!.sets.map((s) => s.weightKg!);
    expect(weights).toHaveLength(2);
    for (const kg of weights) expect([kg, ((kg - 20) / 2.5) % 1]).toEqual([kg, 0]);
  });

  it('[GYM-007] says which kilogram plates go on each side', () => {
    expect(platesAt(92.5, BENCH, KILO_HALL)).toEqual([25, 10, 1.25]);
    expect(platesAt(20, BENCH, KILO_HALL)).toEqual([]);
  });

  it.each([
    ['a tie goes lighter', KILO_HALL, 101.25, BENCH, 100],
    ['plates of half a kilogram', { ...KILO_HALL, plates: [...KILO_HALL.plates, { size: 0.5, pairs: 1 }] }, 21.2, BENCH, 21],
    ['a belt', KILO_HALL, 16, PULL_UP, 16.25],
    ['dumbbells by 2', { ...KILO_HALL, dumbbells: { top: 40, step: 2, missing: [] } }, 21.5, HAMMER_CURL, 22],
    ['a stack', { ...KILO_HALL, pieces: [cableTower({ stack: { top: 90, each: 5, addons: [] } })] }, 33, CABLE_FLY, 35],
  ])('[GYM-007] rounds in kilograms: %s', (_, where, weight, exercise, to) => {
    expect(at(where, weight, exercise, 'kg')).toBe(to);
  });

  it('[GYM-007] earlier workouts are not touched, and read as they did', () => {
    const history = [LAST_WEEK, workout([lift('Bench', [work({ done: true })])], { id: 'before' })];
    const before = JSON.stringify(history);
    const read = () => history.map((s) => formatSets(s.exercises[0]!.sets, 'lb'));
    const reads = read();
    trainAt(startRoutine(upper, history), KILO_HALL, 'lb');
    expect(JSON.stringify(history)).toBe(before);
    expect(read()).toEqual(reads);
    expect(reads[0]).toContain('207.5');
  });

  it('[GYM-007] what is typed there is stored in kilograms as typed, and stays so at the next place', () => {
    const s = workout([lift('Bench', [work({ weightKg: 92.5, done: true }), work()])]);
    expect(trainAt(trainAt(s, KILO_HALL, 'lb'), place(), 'lb').exercises[0]!.sets[0]!.weightKg).toBe(92.5);
  });
});

describe('the other places', () => {
  it('[GYM-007] a place in pounds shows pounds to somebody who uses kilograms', () => {
    expect(unitAt(place(), 'kg')).toBe('lb');
    expect(loadable({ weight: 100, unit: 'kg' }, BENCH, place())).toEqual({ weight: 220, unit: 'lb' });
  });

  it('[GYM-007] with no place it is the unit of the person', () => {
    expect([unitAt(null, 'lb'), unitAt(null, 'kg')]).toEqual(['lb', 'kg']);
    expect(loadable({ weight: 93.4, unit: 'kg' }, BENCH, null)).toEqual({ weight: 92.5, unit: 'kg' });
  });

  it('[GYM-007] a gym added in kilograms starts with a bar and plates in kilograms', () => {
    const gym = added('gym', { unit: 'kg' });
    expect(checkBody('gym', gym)).toEqual({ ok: true });
    expect(gym.unit).toBe('kg');
    expect(at(gym, 205)).toBe(92.5);
  });
});
