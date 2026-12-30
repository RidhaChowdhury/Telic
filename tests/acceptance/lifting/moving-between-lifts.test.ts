import { currentSet, restLeft, shiftRest, skipLift, startLift, staysAfterRest, stopRest } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';

import { doSets, due, fourLifts, indexOf, lift, NOW, onScreen, seconds, tapDoneOnce, work, workout } from './workout';

/** What shows once the rest is over, for a person who was looking at `name`. */
const afterRest = (s: WorkoutSession, name: string) => onScreen(s, staysAfterRest(s, `key-${name}`) ? name : undefined);
/** Both sets of Bench are done and its rest runs. */
const benchFinished = () => tapDoneOnce(doSets(fourLifts(), 1));

describe('looking at another lift', () => {
  it('[LIFT-103] a lift tapped in the bar shows', () => {
    const s = fourLifts();
    expect(onScreen(s)).toBe('Bench');
    expect(onScreen(s, 'Dips')).toBe('Dips');
  });

  it('[LIFT-103] looking at a lift changes no data, not even what is next', () => {
    const s = doSets(fourLifts(), 1);
    const before = JSON.stringify(s);
    expect(onScreen(s, 'Curl')).toBe('Curl');
    expect(JSON.stringify(s)).toBe(before);
    expect(currentSet(s)).toEqual({ exercise: 0, set: 1 });
  });

  it('[LIFT-103] a rest goes on while another lift is looked at', () => {
    const s = tapDoneOnce(fourLifts());
    const left = restLeft(s.rest, NOW);
    expect(left).toBeGreaterThan(0);
    expect(onScreen(s, 'Curl')).toBe('Curl');
    expect(restLeft(s.rest, NOW)).toBe(left);
  });
});

describe('after the last set of a lift', () => {
  it('[LIFT-104] the finished lift stays on screen while its rest runs', () => {
    const s = benchFinished();
    expect(s.rest).not.toBeNull();
    expect(onScreen(s)).toBe('Bench');
  });

  it('[LIFT-104] the next lift shows by itself when the rest ends', () => {
    const s = benchFinished();
    expect(restLeft(s.rest, Date.parse(s.rest!.endsAt))).toBe(0);
    expect(onScreen(stopRest(s))).toBe('Row');
  });

  it('[LIFT-104] the next lift shows when -15 takes away all that is left of the rest', () => {
    const s = benchFinished();
    const fiveLeft = Date.parse(s.rest!.endsAt) - seconds(5);
    expect(onScreen(shiftRest(s, -15, fiveLeft))).toBe('Row');
  });

  it('[LIFT-104] a skipped lift is passed over', () => {
    const skipped = startLift(skipLift(fourLifts(), 1), 0);
    const s = tapDoneOnce(doSets(skipped, 1));
    expect(onScreen(s)).toBe('Bench');
    expect(onScreen(stopRest(s))).toBe('Dips');
  });

  it('[LIFT-104] after the lift at the end of the bar, one left open earlier shows', () => {
    const s = tapDoneOnce(doSets(startLift(fourLifts(), 3), 1));
    expect(onScreen(s)).toBe('Curl');
    expect(onScreen(stopRest(s))).toBe('Bench');
  });

  it('[LIFT-104] someone looking at a lift that is already finished is taken to the next one', () => {
    const s = stopRest(tapDoneOnce(doSets(fourLifts(), 3)));
    expect(afterRest(s, 'Bench')).toBe('Dips');
  });
});

describe('looking at another lift when the rest ends', () => {
  it('[LIFT-105] a lift with sets left stays on screen', () => {
    const s = stopRest(benchFinished());
    expect(due(s)).toBe('Row');
    expect(afterRest(s, 'Curl')).toBe('Curl');
  });

  it('[LIFT-105] a lift with only its last set left stays on screen too', () => {
    const s = workout([lift('Bench', [work()]), lift('Row'), lift('Curl', [work({ done: true }), work()])]);
    const over = stopRest(tapDoneOnce(startLift(s, indexOf(s, 'Bench'))));
    expect(due(over)).toBe('Row');
    expect(afterRest(over, 'Curl')).toBe('Curl');
  });
});
