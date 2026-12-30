import { panelFor, shownLift, startLift, stopRest } from '@/domain/lifting';
import { moveLift } from '@/domain/lifting/edit';
import type { WorkoutSession } from '@/domain/log';

import { doSets, due, indexOf, lift, names, NOW, order, tapDoneOnce, workout } from './workout';

const pair = () => workout([lift('Bench', undefined, 'pair'), lift('Row', undefined, 'pair'), lift('Curl')]);
const three = () =>
  workout([
    lift('Bench'),
    lift('Dips', undefined, 'three'),
    lift('Pushdown', undefined, 'three'),
    lift('Raise', undefined, 'three'),
    lift('Curl'),
  ]);
const effortAskedFor = (s: WorkoutSession) => {
  const p = panelFor(s, shownLift(s));
  return p.kind === 'rest' || p.kind === 'done' ? p.logged.map((at) => `${s.exercises[at.exercise]!.name} ${at.set + 1}`) : [];
};

describe('two lifts in a superset', () => {
  it('[LIFT-115] take turns', () => {
    expect(order(pair())).toEqual(['Bench', 'Row', 'Bench', 'Row', 'Curl', 'Curl']);
  });

  it('[LIFT-115] have no rest between them', () => {
    const s = tapDoneOnce(pair());
    expect(s.rest).toBeNull();
    expect(due(s)).toBe('Row');
  });

  it('[LIFT-115] have one rest, which starts when both sets are done', () => {
    const later = NOW + 45_000;
    const s = tapDoneOnce(tapDoneOnce(pair()), later);
    expect(Date.parse(s.rest!.startedAt)).toBe(later);
    expect(Date.parse(s.rest!.endsAt)).toBeGreaterThan(later);
    // The second round starts without one again.
    expect(tapDoneOnce(stopRest(s)).rest).toBeNull();
  });

  it('[LIFT-115] each get asked for effort, for the round just done', () => {
    const first = tapDoneOnce(tapDoneOnce(pair()));
    expect(effortAskedFor(first)).toEqual(['Bench 1', 'Row 1']);
    const second = tapDoneOnce(tapDoneOnce(stopRest(first)));
    expect(effortAskedFor(second)).toEqual(['Bench 2', 'Row 2']);
  });

  it('[LIFT-115] both get asked when their round is the end of the workout', () => {
    const s = workout([lift('Bench', undefined, 'pair'), lift('Row', undefined, 'pair')]);
    const end = tapDoneOnce(doSets(s, 3));
    expect(end.rest).toBeNull();
    expect(effortAskedFor(end)).toEqual(['Bench 2', 'Row 2']);
  });
});

describe('three lifts in a superset', () => {
  const started = () => startLift(three(), 1);

  it('[LIFT-116] take turns', () => {
    expect(order(started()).slice(0, 6)).toEqual(['Dips', 'Pushdown', 'Raise', 'Dips', 'Pushdown', 'Raise']);
  });

  it('[LIFT-116] rest only after the third', () => {
    const one = tapDoneOnce(started());
    const two = tapDoneOnce(one);
    const round = tapDoneOnce(two);
    expect([one.rest, two.rest]).toEqual([null, null]);
    expect(round.rest).not.toBeNull();
  });

  it.each(['Dips', 'Pushdown', 'Raise'])('[LIFT-116] move as one when %s is moved', (name) => {
    const s = three();
    expect(names(moveLift(s, indexOf(s, name), -1))).toEqual(['Dips', 'Pushdown', 'Raise', 'Bench', 'Curl']);
    expect(names(moveLift(s, indexOf(s, name), 1))).toEqual(['Bench', 'Curl', 'Dips', 'Pushdown', 'Raise']);
  });

  it('[LIFT-116] are not split by a lift that moves past them', () => {
    const s = three();
    expect(names(moveLift(s, indexOf(s, 'Curl'), -1))).toEqual(['Bench', 'Curl', 'Dips', 'Pushdown', 'Raise']);
  });

  it('[LIFT-116] all get asked for effort after a round', () => {
    expect(effortAskedFor(tapDoneOnce(doSets(started(), 2)))).toEqual(['Dips 1', 'Pushdown 1', 'Raise 1']);
  });
});
