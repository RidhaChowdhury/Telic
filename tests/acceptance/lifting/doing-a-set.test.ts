import { DEFAULT_LIFTING, formatGoal, panelFor, shownLift, skipLift, startLift, stopRest, tapDone } from '@/domain/lifting';
import { changeDrop, changeReps, setEffort, setLastSet } from '@/domain/lifting/edit';
import { toKg, type LiftSet, type WeightUnit, type WorkoutSession } from '@/domain/log';

import { doSets, finish, fourLifts, lb, lift, NOW, onScreen, SETTINGS, tapDoneOnce, warmup, work, workout } from './workout';

const FIRST = { exercise: 0, set: 0 };
const panel = (s: WorkoutSession) => panelFor(s, shownLift(s));
/** The sets the panel asks "how many more could you have done?" about. */
const asksEffortFor = (s: WorkoutSession) => {
  const p = panel(s);
  return p.kind === 'rest' || p.kind === 'done' ? p.logged : [];
};
const firstSet = (s: WorkoutSession) => s.exercises[0]!.sets[0]!;

describe('effort', () => {
  it('[LIFT-110] is on until it is turned off', () => {
    expect(DEFAULT_LIFTING.askEffort).toBe(true);
  });

  it('[LIFT-110] is asked in the panel after a work set', () => {
    expect(asksEffortFor(tapDoneOnce(fourLifts()))).toEqual([FIRST]);
  });

  it('[LIFT-110] is not asked after a warm-up', () => {
    const s = tapDoneOnce(workout([lift('Bench', [warmup(), work()])]));
    expect(panel(s).kind).toBe('rest');
    expect(asksEffortFor(s)).toEqual([]);
  });

  it('[LIFT-110] can be changed later, and nothing else about the workout changes', () => {
    const answered = setEffort(doSets(fourLifts(), 1), FIRST, 2);
    const later = doSets(answered, 2);
    const changed = setEffort(later, FIRST, 0);
    expect(firstSet(later).rir).toBe(2);
    expect(firstSet(changed).rir).toBe(0);
    expect(setEffort(changed, FIRST, 2)).toEqual(later);
  });
});

describe("the workout's last set", () => {
  const lastSetDone = () => tapDoneOnce(doSets(fourLifts(), 7));

  it('[LIFT-111] starts no rest', () => {
    expect(tapDoneOnce(doSets(fourLifts(), 6)).rest).not.toBeNull();
    expect(lastSetDone().rest).toBeNull();
  });

  it('[LIFT-111] still asks for effort', () => {
    expect(asksEffortFor(lastSetDone())).toEqual([{ exercise: 3, set: 1 }]);
  });

  it('[LIFT-111] leaves nothing to do, so Finish is offered', () => {
    expect(panel(lastSetDone())).toMatchObject({ kind: 'done', next: null });
  });

  it('[LIFT-111] may be on a lift in the middle, done last', () => {
    const s = workout([lift('Bench', [work()]), lift('Row', [work()]), lift('Curl', [work()])]);
    const row = tapDoneOnce(startLift(doSets(startLift(doSets(s, 1), 2), 1), 1));
    expect(row.rest).toBeNull();
    expect(onScreen(row)).toBe('Row');
    expect(panel(row)).toEqual({ kind: 'done', logged: [{ exercise: 1, set: 0 }], next: null });
  });

  it('[LIFT-111] is the last one left when the other lift is skipped', () => {
    const s = startLift(skipLift(workout([lift('Bench', [work()]), lift('Row')]), 1), 0);
    const done = tapDoneOnce(s);
    expect(done.rest).toBeNull();
    expect(panel(done)).toEqual({ kind: 'done', logged: [FIRST], next: null });
  });
});

describe('a drop set', () => {
  /** One set of 205 for 7 that ends in a drop, with another lift after it. */
  const dropSet = () =>
    setLastSet(workout([lift('Bench', [work({ weightKg: lb(205), reps: 7 })]), lift('Row')]), 0, 'drop', SETTINGS, 'lb');
  const afterOneDone = () => tapDoneOnce(dropSet());

  it('[LIFT-113] the first Done goes on to the drop, with no rest', () => {
    const s = afterOneDone();
    expect(s.rest).toBeNull();
    expect(onScreen(s)).toBe('Bench');
    expect(panel(s)).toEqual({ kind: 'set', at: FIRST });
    expect(formatGoal(firstSet(s), 'lb')).not.toBe(formatGoal(firstSet(dropSet()), 'lb'));
  });

  it('[LIFT-113] the second Done logs the set and the drop, each with its own weight and reps', () => {
    const typed = changeDrop(afterOneDone(), FIRST, { weightKg: lb(155), reps: 11 });
    expect(firstSet(tapDoneOnce(typed))).toMatchObject({
      done: true,
      weightKg: lb(205),
      reps: 7,
      drop: { weightKg: lb(155), reps: 11 },
    });
  });

  it('[LIFT-113] the rest starts after the second Done', () => {
    const later = NOW + 40_000;
    const s = tapDoneOnce(afterOneDone(), later);
    expect(Date.parse(s.rest!.startedAt)).toBe(later);
    expect(onScreen(stopRest(s))).toBe('Row');
  });
});

describe('a set to failure', () => {
  const toFailure = (set: Partial<LiftSet>, unit: WeightUnit) =>
    setLastSet(workout([lift('Bench', [work(set)])]), 0, 'failure', SETTINGS, unit);

  it.each([
    ['pounds', 'lb', lb(205), '205 × max'],
    ['kilograms', 'kg', toKg(92.5, 'kg'), '92.5 × max'],
    ['no weight', 'lb', null, 'max reps'],
  ] as const)('[LIFT-114] its goal reads max, with %s', (_, unit, weightKg, goal) => {
    expect(formatGoal(firstSet(toFailure({ weightKg, reps: 7 }, unit)), unit)).toBe(goal);
  });

  it('[LIFT-114] the reps you got are logged and stay in the finished workout', () => {
    const s = toFailure({ weightKg: lb(205), reps: 7 }, 'lb');
    const got = changeReps(s, FIRST, 13, SETTINGS, 'lb');
    const saved = finish(tapDoneOnce(got));
    expect(firstSet(saved)).toMatchObject({ done: true, reps: 13 });
    expect(formatGoal(firstSet(saved), 'lb')).toBe('205 × 13');
  });

  it('[LIFT-114] without reps nothing is logged', () => {
    const s = toFailure({ weightKg: lb(205), reps: null }, 'lb');
    expect(tapDone(s, FIRST, 'set', SETTINGS, NOW)).toBeNull();
  });
});
