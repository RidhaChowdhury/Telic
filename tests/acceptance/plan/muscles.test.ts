import type { Exercise } from '@/domain/lifting';

import { exercise, sets, setsPerMuscle } from './builder';

const BENCH = exercise('bench', ['chest'], ['triceps', 'front shoulder'], 'compound');
const INCLINE = exercise('incline', ['chest'], ['triceps']);
const PUSHDOWN = exercise('pushdown', ['triceps'], [], 'isolation');
const OVERHEAD = exercise('overhead', ['triceps'], [], 'isolation');
const ALL = [BENCH, INCLINE, PUSHDOWN, OVERHEAD];
const find = (id: string): Exercise | null => ALL.find((e) => e.id === id) ?? null;

describe('sets per muscle in a week', () => {
  it('[PLAN-006] a set counts 1 for its main muscle', () => {
    expect(setsPerMuscle([sets(PUSHDOWN, 3)], find)).toEqual({ triceps: 3 });
  });

  it('[PLAN-006] a set counts 0.5 for each helper', () => {
    expect(setsPerMuscle([sets(BENCH, 3)], find)).toEqual({ chest: 3, triceps: 1.5, 'front shoulder': 1.5 });
  });

  it('[PLAN-006] the lifts of all days add up: 3 and 3 as main muscle, and half of 4 and 3', () => {
    const week = [sets(BENCH, 4), sets(PUSHDOWN, 3), sets(INCLINE, 3), sets(OVERHEAD, 3)];
    expect(setsPerMuscle(week, find)).toEqual({ chest: 7, triceps: 9.5, 'front shoulder': 2 });
  });

  it('[PLAN-006] a lift that is there on two days counts twice', () => {
    expect(setsPerMuscle([sets(BENCH, 4), sets(BENCH, 4)], find)).toEqual({ chest: 8, triceps: 4, 'front shoulder': 4 });
  });

  it('[PLAN-006] a week with no lifts has no sets', () => {
    expect(setsPerMuscle([], find)).toEqual({});
  });
});
