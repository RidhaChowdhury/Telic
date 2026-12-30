import { e1rmKg, exerciseHistory, sessionPrs, setStats } from '@/domain/lifting';
import { fromKg, toKg, type LiftSet, type WorkoutSession } from '@/domain/log';

import { lb, lift, warmup, work, workout } from './workout';

const did = (weight: number, reps: number, over: Partial<LiftSet> = {}): LiftSet =>
  work({ weightKg: lb(weight), reps, done: true, ...over });
/** One finished workout with one lift, Bench. */
const bench = (day: string, sets: LiftSet[]): WorkoutSession =>
  workout([lift('Bench', sets)], { id: day, day, startedAt: `${day}T17:00:00.000Z`, endedAt: `${day}T18:00:00.000Z` });
const history = (sessions: readonly WorkoutSession[]) => exerciseHistory(sessions, { name: 'Bench' });
const newest = (sessions: readonly WorkoutSession[]) => history(sessions).find((r) => r.sessionId === sessions.at(-1)!.id)!;
const inLb = (kg: number) => Math.round(fromKg(kg, 'lb') * 100) / 100;

describe('the best estimate of a lift', () => {
  // Weight times (1 + reps / 30), worked out by hand.
  it.each([
    [205, 8, 259.67],
    [225, 5, 262.5],
    [100, 30, 200],
    [2.5, 12, 3.5],
    [1500, 2, 1600],
  ])('[LIFT-009] %d lb for %d reps is %d lb', (weight, reps, estimate) => {
    expect(inLb(e1rmKg(lb(weight), reps))).toBe(estimate);
  });

  it('[LIFT-009] is the same rule in kilograms', () => {
    expect(e1rmKg(toKg(100, 'kg'), 6)).toBeCloseTo(120, 6);
  });

  it('[LIFT-009] comes from the set with the highest one, not from the heaviest set', () => {
    // 225 for 2 is 240. 205 for 8 is 259.67.
    expect(inLb(setStats([did(225, 2), did(205, 8)]).e1rmKg)).toBe(259.67);
  });

  it('[LIFT-009] is the same number on the page of the lift as in the workout', () => {
    const sets = [did(205, 8), did(205, 7), did(205, 6)];
    expect(newest([bench('2026-03-02', sets)]).e1rmKg).toBe(setStats(sets).e1rmKg);
    expect(inLb(setStats(sets).e1rmKg)).toBe(259.67);
  });
});

describe('what never counts toward the best estimate', () => {
  const real = did(205, 8);

  it('[LIFT-009] a warm-up, even one that was heavier', () => {
    const sets = [{ ...warmup(), weightKg: lb(315), done: true }, real];
    expect(inLb(newest([bench('2026-03-02', sets)]).e1rmKg)).toBe(259.67);
  });

  it('[LIFT-009] the lighter part of a drop set, even one that comes out higher', () => {
    // 185 for 20 would be 308.33.
    const sets = [did(205, 8, { style: 'drop', drop: { weightKg: lb(185), reps: 20 } })];
    expect(inLb(newest([bench('2026-03-02', sets)]).e1rmKg)).toBe(259.67);
  });

  it('[LIFT-009] the first part of a drop set does count', () => {
    const sets = [did(185, 8), did(205, 8, { style: 'drop', drop: { weightKg: lb(165), reps: 5 } })];
    expect(inLb(newest([bench('2026-03-02', sets)]).e1rmKg)).toBe(259.67);
  });

  it('[LIFT-009] a set that was not done', () => {
    expect(inLb(newest([bench('2026-03-02', [real, work({ weightKg: lb(315), reps: 8 })])]).e1rmKg)).toBe(259.67);
  });

  it('[LIFT-009] a set with no weight or no reps', () => {
    const sets = [real, work({ weightKg: null, reps: 20, done: true }), did(315, 0)];
    expect(inLb(newest([bench('2026-03-02', sets)]).e1rmKg)).toBe(259.67);
  });
});

describe('a record', () => {
  const before = bench('2026-03-02', [did(205, 8)]);

  it('[LIFT-009] is made by a higher estimate with less weight', () => {
    // 200 for 10 is 266.67.
    const today = bench('2026-03-09', [did(200, 10)]);
    expect(sessionPrs([before, today], today).map((r) => r.kinds)).toEqual([['e1rm']]);
    expect(newest([before, today]).prs).toEqual(['e1rm']);
  });

  it('[LIFT-009] is not made by a warm-up or by the lighter part of a drop set', () => {
    const today = bench('2026-03-09', [
      { ...warmup(), weightKg: lb(225), reps: 10, done: true },
      did(200, 5, { style: 'drop', drop: { weightKg: lb(190), reps: 20 } }),
    ]);
    expect(sessionPrs([before, today], today)).toEqual([]);
    expect(newest([before, today]).prs).toEqual([]);
  });
});
