import { removeLift, restoreLift, shownAfterRemoval, shownLift, startLift, stopRest, type RemovedLift } from '@/domain/lifting';
import { activityFor } from '@/domain/lifting/activity';
import { setEffort, setNote } from '@/domain/lifting/edit';
import type { WorkoutSession } from '@/domain/log';

import {
  doSets,
  fourLifts,
  indexOf,
  lift,
  names,
  NOW,
  onScreen,
  order,
  restingFrom,
  seconds,
  SETTINGS,
  tapDoneOnce,
  workout,
} from './workout';

const remove = (s: WorkoutSession, name: string, nowMs = NOW) => removeLift(s, indexOf(s, name), SETTINGS, nowMs);
const undo = (after: { session: WorkoutSession; removed: RemovedLift | null }, nowMs: number) =>
  restoreLift(after.session, after.removed!, nowMs);
/** The lift that shows after the one on screen is removed. */
const thenShows = (s: WorkoutSession) => {
  const at = shownLift(s);
  const { session } = removeLift(s, at, SETTINGS, NOW);
  return session.exercises[shownLift(session, shownAfterRemoval(session, at))]?.name;
};
const pair = () => workout([lift('Bench'), lift('Dips', undefined, 'pair'), lift('Row', undefined, 'pair'), lift('Curl')]);

describe('removing a lift', () => {
  it('[LIFT-122] takes it out at once, also when sets were logged on it', () => {
    const { session } = remove(doSets(fourLifts(), 1), 'Bench');
    expect(names(session)).toEqual(['Row', 'Dips', 'Curl']);
  });

  it('[LIFT-122] hands back what Undo needs, with the name of the lift', () => {
    const { removed } = remove(fourLifts(), 'Dips');
    expect(removed!.lift.name).toBe('Dips');
  });

  it('[LIFT-122] leaves the other lifts as they were', () => {
    const s = doSets(fourLifts(), 3);
    const others = s.exercises.filter((e) => e.name !== 'Dips');
    expect(remove(s, 'Dips').session.exercises).toEqual(others);
  });

  it('[LIFT-122] works for the only lift', () => {
    const { session, removed } = remove(workout([lift('Bench')]), 'Bench');
    expect(session.exercises).toEqual([]);
    expect(removed).not.toBeNull();
  });
});

describe('Undo', () => {
  const EIGHT_SECONDS_LATER = NOW + seconds(8);

  it('[LIFT-123] gives back the place, the sets, the note, the effort and the running rest', () => {
    const at = { exercise: 1, set: 1 };
    const s = setNote(setEffort(tapDoneOnce(doSets(startLift(fourLifts(), 1), 1)), at, 1), 1, 'Elbows in');
    const after = remove(s, 'Row');
    expect(JSON.stringify(after.session)).not.toContain('Elbows in');
    expect(undo(after, EIGHT_SECONDS_LATER)).toEqual(s);
  });

  it.each(['Dips', 'Row'])('[LIFT-123] gives %s back its superset, with both in their places', (name) => {
    const round = tapDoneOnce(doSets(startLift(pair(), 1), 1));
    const s = setNote(setEffort(round, { exercise: indexOf(round, name), set: 0 }, 3), indexOf(round, name), 'Slow down');
    expect(undo(remove(s, name), EIGHT_SECONDS_LATER)).toEqual(s);
  });

  it('[LIFT-123] puts the first and the last lift back at their ends', () => {
    for (const name of ['Bench', 'Curl'])
      expect(names(undo(remove(fourLifts(), name), EIGHT_SECONDS_LATER))).toEqual(['Bench', 'Row', 'Dips', 'Curl']);
  });

  it('[LIFT-123] does not start a rest again that would be over by now', () => {
    const s = tapDoneOnce(fourLifts());
    const threeLeft = Date.parse(s.rest!.endsAt) - seconds(3);
    expect(undo(remove(s, 'Bench', threeLeft), threeLeft + seconds(8))).toEqual({ ...s, rest: null });
  });
});

describe('the page after the lift on screen is removed', () => {
  it('[LIFT-124] is the lift after it', () => {
    expect(thenShows(startLift(fourLifts(), 1))).toBe('Dips');
  });

  it('[LIFT-124] is the lift after it, also when that one is finished', () => {
    const s = startLift(doSets(startLift(fourLifts(), 2), 2), 1);
    expect(onScreen(s)).toBe('Row');
    expect(thenShows(s)).toBe('Dips');
  });

  it('[LIFT-124] is the lift before it when it was the last', () => {
    expect(thenShows(startLift(fourLifts(), 3))).toBe('Dips');
  });
});

describe('removing one lift of a superset', () => {
  it.each(['Dips', 'Row'])(
    '[LIFT-125] without %s the other half of a pair is a normal lift, with a rest after each set',
    (name) => {
      const { session } = remove(startLift(pair(), 1), name);
      const other = name === 'Dips' ? 'Row' : 'Dips';
      const set = tapDoneOnce(startLift(session, indexOf(session, other)));
      expect(restingFrom(set)).toBe(other);
      expect(order(stopRest(set)).slice(0, 2)).toEqual([other, 'Curl']);
    },
  );

  it.each([
    ['Dips', ['Row', 'Raise', 'Row', 'Raise']],
    ['Row', ['Dips', 'Raise', 'Dips', 'Raise']],
    ['Raise', ['Dips', 'Row', 'Dips', 'Row']],
  ])('[LIFT-125] without %s the other two of three still take turns', (name, turns) => {
    const three = ['Dips', 'Row', 'Raise'].map((n) => lift(n, undefined, 'three'));
    const { session } = remove(workout(three), name);
    expect(tapDoneOnce(session).rest).toBeNull();
    expect(order(session)).toEqual(turns);
  });
});

describe('removing a lift while a rest runs', () => {
  it('[LIFT-126] ends the rest that came from it, so there is no end to alert for', () => {
    const s = tapDoneOnce(fourLifts());
    expect(activityFor(s, 'lb').restEndsAt).toBe(Date.parse(s.rest!.endsAt));
    const { session } = remove(s, 'Bench');
    expect(session.rest).toBeNull();
    expect(activityFor(session, 'lb').restEndsAt).toBeNull();
  });

  it('[LIFT-126] leaves the rest alone when another lift is removed', () => {
    const s = tapDoneOnce(startLift(fourLifts(), 2));
    for (const name of ['Bench', 'Curl']) {
      const { session } = remove(s, name);
      expect(restingFrom(session)).toBe('Dips');
      expect(session.rest!.endsAt).toBe(s.rest!.endsAt);
    }
  });

  it.each(['Dips', 'Row'])('[LIFT-126] a rest after a superset round goes on when %s is removed', (name) => {
    const s = tapDoneOnce(doSets(startLift(pair(), 1), 1));
    const { session } = remove(s, name);
    expect(restingFrom(session)).toBe(name === 'Dips' ? 'Row' : 'Dips');
    expect(session.rest!.endsAt).toBe(s.rest!.endsAt);
  });
});
