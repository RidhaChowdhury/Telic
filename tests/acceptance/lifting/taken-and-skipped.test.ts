import { bringBack, doLater, liftsLeft, panelFor, setsDone, shownLift, skipLift } from '@/domain/lifting';
import { swapLift } from '@/domain/lifting/edit';
import { applyChanges, routineChanges } from '@/domain/lifting/summary';

import {
  doSets,
  due,
  finish,
  fourLifts,
  indexOf,
  lift,
  names,
  onScreen,
  order,
  plan,
  routine,
  startRoutine,
  workout,
} from './workout';

describe('the machine is taken', () => {
  it('[LIFT-130] the next lift is done now, and this one right after it', () => {
    expect(order(doLater(fourLifts(), 0))).toEqual(['Row', 'Row', 'Bench', 'Bench', 'Dips', 'Dips', 'Curl', 'Curl']);
  });

  it('[LIFT-130] a lift put off half way comes back for the sets it has left', () => {
    const s = doLater(doSets(fourLifts(), 1), 0);
    expect(onScreen(s)).toBe('Row');
    expect(order(s).slice(0, 4)).toEqual(['Row', 'Row', 'Bench', 'Dips']);
  });

  it('[LIFT-130] a superset is put off together', () => {
    const s = workout([lift('Bench', undefined, 'pair'), lift('Row', undefined, 'pair'), lift('Dips'), lift('Curl')]);
    expect(order(doLater(s, 0))).toEqual(['Dips', 'Dips', 'Bench', 'Row', 'Bench', 'Row', 'Curl', 'Curl']);
  });

  it('[LIFT-130] a swap puts the new lift in its place, and it is next', () => {
    const s = swapLift(fourLifts(), 0, [lift('Push-up')]);
    expect(names(s)).toEqual(['Push-up', 'Row', 'Dips', 'Curl']);
    expect(due(s)).toBe('Push-up');
  });

  it('[LIFT-130] a swap half way keeps the sets that were done', () => {
    const s = swapLift(doSets(fourLifts(), 1), 0, [lift('Push-up')]);
    expect(names(s)).toEqual(['Bench', 'Push-up', 'Row', 'Dips', 'Curl']);
    expect(s.exercises[0]!.sets).toEqual([expect.objectContaining({ done: true, reps: 8 })]);
    expect(due(s)).toBe('Push-up');
  });

  it('[LIFT-130] skipping goes on to the next lift', () => {
    expect(onScreen(skipLift(fourLifts(), 0))).toBe('Row');
  });
});

describe('a skipped lift', () => {
  it('[LIFT-131] is not counted', () => {
    expect(setsDone(fourLifts())).toEqual({ done: 0, total: 8 });
    const s = skipLift(fourLifts(), 1);
    expect(setsDone(s)).toEqual({ done: 0, total: 6 });
    expect(liftsLeft(s).map((l) => s.exercises[l.exercise]!.name)).toEqual(['Bench', 'Dips', 'Curl']);
  });

  it('[LIFT-131] is never offered while the workout goes on', () => {
    const s = skipLift(fourLifts(), 0);
    expect(order(s)).toEqual(['Row', 'Row', 'Dips', 'Dips', 'Curl', 'Curl']);
  });

  it('[LIFT-131] does not keep the workout from being finished', () => {
    const s = doSets(skipLift(fourLifts(), 0), 6);
    expect(panelFor(s, shownLift(s))).toMatchObject({ kind: 'done', next: null });
  });

  it('[LIFT-131] stays in the plan', () => {
    const upper = routine([plan('Bench'), plan('Row')]);
    const s = finish(doSets(skipLift(startRoutine(upper), 0), 0));
    const changes = routineChanges(s, upper);
    expect(changes).toEqual([]);
    expect(applyChanges(upper, changes)).toEqual(upper);
  });

  it('[LIFT-131] can be brought back: it is next, and counted again', () => {
    const skipped = skipLift(fourLifts(), 1);
    const s = bringBack(skipped, indexOf(skipped, 'Row'));
    expect(onScreen(s)).toBe('Row');
    expect(setsDone(s)).toEqual({ done: 0, total: 8 });
    expect(order(s).filter((n) => n === 'Row')).toHaveLength(2);
  });

  it('[LIFT-131] keeps its done sets when it is brought back', () => {
    const s = bringBack(skipLift(doSets(fourLifts(), 1), 0), 0);
    expect(s.exercises[0]!.sets.map((x) => x.done)).toEqual([true, false]);
    expect(setsDone(s)).toEqual({ done: 1, total: 8 });
  });
});
