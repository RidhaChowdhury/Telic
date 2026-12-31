import { reopenSet, setsDone, setsKept, skipLift } from '@/domain/lifting';
import { changeReps, setLastSet } from '@/domain/lifting/edit';
import type { WorkoutSession } from '@/domain/log';

import { doSets, fourLifts, SETTINGS } from './workout';

/** The header says "2 of 8 sets", the button of Finish early "Finish with 2 sets". */
const header = (s: WorkoutSession) => setsDone(s).done;
const button = (s: WorkoutSession) => setsKept(s);
const open = (s: WorkoutSession, exercise: number, set: number) => reopenSet(s, { exercise, set });

describe('Finish early gives one number of sets, in the header and on the button', () => {
  it('[LIFT-146] when nothing was opened again', () => {
    const s = doSets(fourLifts(), 2);
    expect([header(s), button(s)]).toEqual([2, 2]);
  });

  it('[LIFT-146] when a finished set was opened again', () => {
    const s = open(doSets(fourLifts(), 2), 0, 1);
    expect(button(s)).toBe(header(s));
  });

  it('[LIFT-146] when it was opened again and got other numbers', () => {
    const s = changeReps(open(doSets(fourLifts(), 2), 0, 1), { exercise: 0, set: 1 }, 5, SETTINGS, 'lb');
    expect(button(s)).toBe(header(s));
  });

  it('[LIFT-146] when two were opened again, in two lifts', () => {
    const s = open(open(doSets(fourLifts(), 4), 0, 0), 1, 1);
    expect(button(s)).toBe(header(s));
  });

  it('[LIFT-146] when the only finished set was opened again', () => {
    const s = open(doSets(fourLifts(), 1), 0, 0);
    expect(button(s)).toBe(header(s));
  });

  it('[LIFT-146] when a whole drop set was opened again', () => {
    // The second set of the first lift is a drop set, so it takes two taps on Done.
    const s = open(doSets(setLastSet(fourLifts(), 0, 'drop', SETTINGS, 'lb'), 3), 0, 1);
    expect(button(s)).toBe(header(s));
  });

  it('[LIFT-146] when a set of a skipped lift was opened again', () => {
    const s = open(skipLift(doSets(fourLifts(), 1), 0), 0, 0);
    expect(button(s)).toBe(header(s));
  });

  it('[LIFT-146] when it was done again', () => {
    const s = doSets(open(doSets(fourLifts(), 2), 0, 1), 1);
    expect([header(s), button(s)]).toEqual([2, 2]);
  });
});
