import type { ExercisePlan } from '@/domain/lifting';
import { buildExercises } from '@/domain/lifting';
import { toKg, type WeightUnit, type WorkoutSession } from '@/domain/log';
import { makeChoice, todaysSession } from '@/domain/today';

import { aLiftingDay } from '../today/day';
import { finish, plan, routine, SETTINGS, startRoutine } from './workout';

/** Bench 4 sets, Row 3, Curl 1. All of them 8 to 12 reps, in a routine that is on Today as Upper. */
const RANGE: Partial<ExercisePlan> = { repMin: 8, repMax: 12 };
const UPPER = routine([plan('Bench', 4, RANGE, 'compound'), plan('Row', 3, RANGE), plan('Curl', 1, RANGE, 'isolation')]);
const at = (day: string) => ({ id: day, day, startedAt: `${day}T17:00:00.000Z` });

/** Whether the workout is to be the lighter one, as Today, Lift and the workout read it. */
const picked = (pick: 'full' | 'lighter') => {
  const day = aLiftingDay({ band: 'recover' });
  return todaysSession({ ...day, choices: [makeChoice(day, { pick })] })?.selected === 'lighter';
};
const start = (pick: 'full' | 'lighter', before: readonly WorkoutSession[] = [], unit: WeightUnit = 'lb') =>
  startRoutine(UPPER, before, { lighter: picked(pick), unit, ...at('2026-03-09') });
const doAll = (s: WorkoutSession, weightKg: number, reps: number, rir: number): WorkoutSession =>
  finish({
    ...s,
    exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, weightKg, reps, rir, done: true })) })),
  });
const work = (s: WorkoutSession) => s.exercises.map((e) => e.sets.filter((x) => x.kind !== 'warmup'));
const setCounts = (s: WorkoutSession) => work(s).map((sets) => sets.length);
const weights = (s: WorkoutSession) => [...new Set(work(s).flatMap((sets) => sets.map((x) => x.weightKg)))];

describe('the lighter version', () => {
  it('[LIFT-005] has the same lifts with one set less on each, and never none', () => {
    const [full, lighter] = [start('full'), start('lighter')];
    expect(setCounts(full)).toEqual([4, 3, 1]);
    expect(setCounts(lighter)).toEqual([3, 2, 1]);
    expect(lighter.exercises.map((e) => e.name)).toEqual(full.exercises.map((e) => e.name));
  });

  it('[LIFT-005] is only for the day: the routine keeps its sets', () => {
    start('lighter');
    expect(UPPER.exercises.map((e) => e.sets)).toEqual([4, 3, 1]);
  });
});

describe.each(['lb', 'kg'] as const)('the weights of the lighter version, in %s', (unit) => {
  const usual = toKg(unit === 'lb' ? 185 : 85, unit);
  const lastTime = (reps: number, rir: number) => doAll(startRoutine(UPPER, [], { unit, ...at('2026-03-02') }), usual, reps, rir);

  it.each([
    ['earned more weight', 12, 1],
    ['earned a big jump', 12, 4],
    ['was an ordinary day', 10, 1],
    ['was a hard day', 5, 0],
  ])('[LIFT-005] are those of last time when that %s', (_, reps, rir) => {
    const lighter = start('lighter', [lastTime(reps, rir)], unit);
    const [weight, ...others] = weights(lighter);
    expect(others).toEqual([]);
    expect(weight).toBeCloseTo(usual, 6);
  });

  it('[LIFT-005] go up in the full session, so holding them is what lighter does', () => {
    expect(weights(start('full', [lastTime(12, 1)], unit))[0]).toBeGreaterThan(usual);
  });

  it('[LIFT-005] are not explained as more weight', () => {
    const args = { plans: UPPER.exercises, sessions: [lastTime(12, 1)], unit, settings: SETTINGS };
    const reasons = (pick: 'full' | 'lighter') => buildExercises({ ...args, lighter: picked(pick) }).map((b) => b.reason);
    expect(reasons('full')).toContain('add-weight');
    expect(reasons('lighter').filter((r) => r === 'add-weight' || r === 'big-jump')).toEqual([]);
  });

  it.each([
    ['earns no jump, however strong it was', 20, 4],
    ['costs nothing, however weak it was', 3, 0],
  ])('[LIFT-005] a lighter workout %s', (_, reps, rir) => {
    const before = [lastTime(10, 1)];
    const next = (sessions: readonly WorkoutSession[]) =>
      buildExercises({ plans: UPPER.exercises, sessions, unit, settings: SETTINGS });
    const today = doAll(start('lighter', before, unit), usual, reps, rir);
    expect(next([...before, today])).toEqual(next(before));
  });

  it('[LIFT-005] a jump that was earned before a lighter day is still there after it', () => {
    const before = [lastTime(12, 1)];
    const today = doAll(start('lighter', before, unit), usual, 8, 2);
    const next = startRoutine(UPPER, [...before, today], { unit, ...at('2026-03-16') });
    expect(weights(next)).toEqual(weights(start('full', before, unit)));
    expect(weights(next)[0]).toBeGreaterThan(usual);
  });
});
