import { buildExercises } from '@/domain/lifting';
import type { WeightUnit, WorkoutSession } from '@/domain/log';
import { toKg } from '@/domain/log';

import { finish, plan, routine, SETTINGS, startRoutine } from './workout';

const UPPER = routine([plan('Bench', 4, {}, 'compound'), plan('Curl', 3)]);
const at = (day: string) => ({ id: day, day, startedAt: `${day}T17:00:00.000Z` });

/** Does every set of a workout with this weight and these reps, and finishes it. */
const doAll = (s: WorkoutSession, weightKg: number, reps: number, rir: number): WorkoutSession =>
  finish({
    ...s,
    exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, weightKg, reps, rir, done: true })) })),
  });
const nextTime = (sessions: readonly WorkoutSession[], unit: WeightUnit) =>
  buildExercises({ plans: UPPER.exercises, sessions, unit, settings: SETTINGS });

describe.each(['lb', 'kg'] as const)('after a lighter day, in %s', (unit) => {
  const usual = toKg(unit === 'lb' ? 185 : 85, unit);
  const lastWeek = doAll(startRoutine(UPPER, [], { unit, ...at('2026-03-02') }), usual, 7, 1);
  const today = (lighter: boolean, weightKg: number, reps: number, rir: number) =>
    doAll(startRoutine(UPPER, [lastWeek], { lighter, unit, ...at('2026-03-09') }), weightKg, reps, rir);

  it('[LIFT-140] a strong one earns no weight jump', () => {
    // The same sets on a normal day would.
    expect(nextTime([lastWeek, today(false, usual, 20, 4)], unit)).not.toEqual(nextTime([lastWeek], unit));
    expect(nextTime([lastWeek, today(true, usual, 20, 4)], unit)).toEqual(nextTime([lastWeek], unit));
  });

  it('[LIFT-140] a weak one costs nothing', () => {
    expect(nextTime([lastWeek, today(false, usual / 2, 3, 0)], unit)).not.toEqual(nextTime([lastWeek], unit));
    expect(nextTime([lastWeek, today(true, usual / 2, 3, 0)], unit)).toEqual(nextTime([lastWeek], unit));
  });

  it('[LIFT-140] a lift done for the first time is still a first time', () => {
    const first = doAll(startRoutine(UPPER, [], { lighter: true, unit, ...at('2026-03-09') }), usual, 8, 2);
    expect(nextTime([first], unit)).toEqual(nextTime([], unit));
  });
});
