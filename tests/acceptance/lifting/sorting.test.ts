import { moveUnit } from '@/domain/lifting/edit';
import { dropIndex } from '@/domain/lifting/routineEdit';

import { doSets, due, fourLifts, lift, names, onScreen, restingFrom, tapDoneOnce, workout } from './workout';

/** Four lifts in the bar, each 60 points wide. */
const WIDTHS = [60, 60, 60, 60];

describe('letting go where it began', () => {
  // A touch that iOS cancels never reaches these rules: see [LIFT-118] in docs/build/PHONE_CHECKS.md.
  it.each([
    ['without moving', 0],
    ['after a small slide right', 20],
    ['after a small slide left', -20],
  ])('[LIFT-118] a lift let go %s changes nothing', (_, slid) => {
    const s = tapDoneOnce(fourLifts());
    expect(moveUnit(s, 1, dropIndex(1, slid, WIDTHS))).toEqual(s);
  });
});

describe('sorting while a rest runs', () => {
  /** Bench has one set done and rests. */
  const resting = () => tapDoneOnce(fourLifts());

  it('[LIFT-119] the page follows the lift to its new place', () => {
    const s = moveUnit(resting(), 0, 2);
    expect(names(s)).toEqual(['Row', 'Dips', 'Bench', 'Curl']);
    expect(onScreen(s)).toBe('Bench');
  });

  it('[LIFT-119] the rest follows the lift, and ends at the same moment', () => {
    const before = resting();
    const s = moveUnit(before, 0, 2);
    expect(restingFrom(s)).toBe('Bench');
    expect(s.rest!.startedAt).toBe(before.rest!.startedAt);
    expect(s.rest!.endsAt).toBe(before.rest!.endsAt);
  });

  it('[LIFT-119] the last set follows the lift, so its next set is still due', () => {
    const s = moveUnit(resting(), 0, 2);
    expect(s.lastSet).toEqual({ exercise: 2, set: 0 });
    expect(due(s)).toBe('Bench');
  });

  it('[LIFT-119] all three stay with their lift when another one is moved past it', () => {
    const s = moveUnit(resting(), 3, 0);
    expect(names(s)).toEqual(['Curl', 'Bench', 'Row', 'Dips']);
    expect(onScreen(s)).toBe('Bench');
    expect(restingFrom(s)).toBe('Bench');
    expect(s.lastSet).toEqual({ exercise: 1, set: 0 });
  });

  it('[LIFT-119] a superset takes its rest along', () => {
    const s = tapDoneOnce(doSets(workout([lift('Bench', undefined, 'pair'), lift('Row', undefined, 'pair'), lift('Curl')]), 1));
    const moved = moveUnit(s, 0, 1);
    expect(names(moved)).toEqual(['Curl', 'Bench', 'Row']);
    expect(restingFrom(moved)).toBe('Row');
    expect(onScreen(moved)).toBe('Bench');
  });

  it('[LIFT-119] a lift someone is looking at stays on screen when it is moved', () => {
    expect(onScreen(moveUnit(resting(), 3, 1), 'Curl')).toBe('Curl');
  });
});
