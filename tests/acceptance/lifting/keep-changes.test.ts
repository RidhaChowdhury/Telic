import { addSet, changeRest, removeLastSet, setLastSet } from '@/domain/lifting/edit';
import { applyChanges, routineChanges } from '@/domain/lifting/summary';
import type { WorkoutSession } from '@/domain/log';

import { doSets, finish, lift, plan, routine, SETTINGS, startRoutine, work } from './workout';

const UPPER = routine([plan('Bench', 3, { restSec: 120 }), plan('Curl', 3)]);
/** Upper with 100 for 8 filled in on every set, before anything is done. */
const start = (r = UPPER) => {
  const s = startRoutine(r);
  return {
    ...s,
    exercises: s.exercises.map((e) => ({
      ...e,
      sets: lift(
        e.name,
        e.sets.map((x) => work({ style: x.style })),
      ).sets,
    })),
  };
};
/** Does the first set, finishes, and answers "Keep" to everything the summary offers. */
const keepAll = (s: WorkoutSession, r = UPPER) => applyChanges(r, routineChanges(finish(doSets(s, 1)), r));
const bench = (over: object) => ({ ...UPPER, exercises: [{ ...UPPER.exercises[0]!, ...over }, UPPER.exercises[1]!] });

describe('keeping what was changed today', () => {
  it('[LIFT-142] nothing is offered when nothing was changed', () => {
    expect(routineChanges(finish(doSets(start(), 1)), UPPER)).toEqual([]);
  });

  it('[LIFT-142] an added set can be kept in the plan', () => {
    expect(keepAll(addSet(start(), 0))).toEqual(bench({ sets: 4 }));
  });

  it('[LIFT-142] a set taken away can be kept in the plan', () => {
    expect(keepAll(removeLastSet(start(), 0))).toEqual(bench({ sets: 2 }));
  });

  it.each(['drop', 'failure'] as const)('[LIFT-142] a last set made "%s" can be kept in the plan', (style) => {
    expect(keepAll(setLastSet(start(), 0, style, SETTINGS, 'lb'))).toEqual(bench({ lastSet: style }));
  });

  it('[LIFT-142] a last set made normal again can be kept in the plan', () => {
    const planned = bench({ lastSet: 'failure' });
    expect(keepAll(setLastSet(start(planned), 0, null, SETTINGS, 'lb'), planned)).toEqual(UPPER);
  });

  it('[LIFT-142] a changed rest can be kept in the plan', () => {
    expect(keepAll(changeRest(start(), 0, 150))).toEqual(bench({ restSec: 150 }));
  });

  it('[LIFT-142] changes to two lifts can both be kept', () => {
    const kept = keepAll(changeRest(addSet(start(), 1), 0, 150));
    expect(kept.exercises.map((p) => [p.name, p.sets, p.restSec])).toEqual([
      ['Bench', 3, 150],
      ['Curl', 4, null],
    ]);
  });

  it('[LIFT-142] an added set that was also made a drop set can be kept as both', () => {
    expect(keepAll(setLastSet(addSet(start(), 0), 0, 'drop', SETTINGS, 'lb'))).toEqual(bench({ sets: 4, lastSet: 'drop' }));
  });
});
