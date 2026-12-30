import { SETTINGS as KEYS } from '@/contracts/settings';
import { e1rmKg, exerciseHistory, sessionPrs, setStats } from '@/domain/lifting';
import { fromKg, type LiftSet, type WorkoutSession } from '@/domain/log';

import { lb, lift, work, workout } from './workout';

/** The setting is `lift.log.formula`. Its value is given last, and without it the formula is the usual one, Epley. */
const did = (weight: number, reps: number): LiftSet => work({ weightKg: lb(weight), reps, done: true });
const bench = (day: string, sets: LiftSet[]): WorkoutSession =>
  workout([lift('Bench', sets)], { id: day, day, startedAt: `${day}T17:00:00.000Z`, endedAt: `${day}T18:00:00.000Z` });
const inLb = (kg: number) => Math.round(fromKg(kg, 'lb') * 100) / 100;

// 200 for 12 is 280 by Epley and 288 by Brzycki. 242 for 5 is 282.33 and 272.25. So they disagree on which is better.
const manyReps = bench('2026-03-02', [did(200, 12)]);
const fewReps = bench('2026-03-09', [did(242, 5)]);

describe('Brzycki, when it is picked', () => {
  // Weight times 36 / (37 - reps), worked out by hand.
  it.each([
    [205, 1, 205],
    [225, 5, 253.13],
    [200, 12, 288],
  ])('[LIFT-009] %d lb for %d reps is %d lb', (weight, reps, estimate) => {
    expect(inLb(e1rmKg(lb(weight), reps, 'brzycki'))).toBe(estimate);
  });

  it.each([36, 37, 38, 100, 1000])('[LIFT-009] %d reps never give an endless or a lower number than the weight', (reps) => {
    const estimate = e1rmKg(lb(100), reps, 'brzycki');
    expect(Number.isFinite(estimate)).toBe(true);
    expect(estimate).toBeGreaterThanOrEqual(lb(100));
  });

  it('[LIFT-009] is used in the workout and on the page of the lift alike', () => {
    expect(inLb(setStats(manyReps.exercises[0]!.sets, 'brzycki').e1rmKg)).toBe(288);
    expect(inLb(exerciseHistory([manyReps], { name: 'Bench' }, 'brzycki')[0]!.e1rmKg)).toBe(288);
  });

  it('[LIFT-009] decides what a record is, on both', () => {
    const both = [manyReps, fewReps];
    const kinds = (formula: 'epley' | 'brzycki') => sessionPrs(both, fewReps, formula).flatMap((r) => r.kinds);
    const marks = (formula: 'epley' | 'brzycki') =>
      exerciseHistory(both, { name: 'Bench' }, formula).find((r) => r.sessionId === fewReps.id)!.prs;
    expect(kinds('epley')).toEqual(['e1rm', 'heaviest']);
    expect(marks('epley')).toEqual(['e1rm', 'heaviest']);
    expect(kinds('brzycki')).toEqual(['heaviest']);
    expect(marks('brzycki')).toEqual(['heaviest']);
  });
});

describe('the usual formula', () => {
  it('[LIFT-009] is Epley', () => {
    expect(KEYS['lift.log.formula'].default).toBe('epley');
    expect(e1rmKg(lb(200), 12)).toBe(e1rmKg(lb(200), 12, 'epley'));
    expect(inLb(e1rmKg(lb(200), 12))).toBe(280);
  });
});
