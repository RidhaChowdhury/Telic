import { LIBRARY } from '@/data/exercises/library';

import { toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '../../log';
import {
  bringBack,
  buildExercises,
  currentSet,
  DEFAULT_LIFTING as S,
  doLater,
  finishSession,
  finishSet,
  formatGoal,
  insteadOf,
  lastNote,
  liftsLeft,
  panelFor,
  planFor,
  removeLift as remove,
  reopenSet,
  restoreLift,
  roundOf,
  setsDone,
  sessionPrs,
  setsKept,
  setStats,
  shiftRest,
  shortNames,
  shownAfterRemoval,
  shownLift,
  skipLift,
  startLift,
  staysAfterRest,
  stopRest,
  tapDone,
  undoDone,
  type Exercise,
} from '..';
import { activityFor } from '../activity';
import {
  addSet,
  canJoinNext,
  changeDrop,
  changeRest,
  changeWeight,
  joinNext,
  linkWithNext,
  moveLift,
  moveUnit,
  setEffort,
  setLastSet,
  setNote,
  swapLift,
  units,
  unlink,
} from '../edit';

const lb = (n: number) => toKg(n, 'lb');
const lift = (id: string): Exercise => ({
  id,
  name: id,
  liftType: 'compound',
  equipment: 'barbell',
  lowerBody: false,
  primaryMuscles: [],
  secondaryMuscles: [],
});
const work = (w: number | null = 100, reps: number | null = 8): LiftSet => ({
  weightKg: w === null ? null : lb(w),
  reps,
  done: false,
  kind: 'work',
  rir: null,
});
const exercise = (id: string, sets: LiftSet[] = [work(), work()], superset: string | null = null): LiftExercise => ({
  name: id,
  exerciseId: id,
  plan: { ...planFor(lift(id), id, sets.length), superset },
  sets,
});
const session = (exercises: LiftExercise[], over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 's1',
  kind: 'lift',
  title: 'Upper',
  day: '2026-12-21',
  startedAt: '2026-12-21T10:00:00.000Z',
  endedAt: null,
  exercises,
  run: null,
  mobility: null,
  notes: '',
  rest: null,
  ...over,
});
const NOW = Date.parse('2026-12-21T10:10:00.000Z');
const four = () => session(['a', 'b', 'c', 'd'].map((id) => exercise(id)));
const trio = () =>
  session([
    exercise('a'),
    exercise('x', undefined, 'g'),
    exercise('y', undefined, 'g'),
    exercise('z', undefined, 'g'),
    exercise('b'),
  ]);
const pair = () => session([exercise('a'), exercise('x', undefined, 'g'), exercise('y', undefined, 'g'), exercise('b')]);
const names = (s: WorkoutSession) => s.exercises.map((e) => e.name).join('');
const groups = (s: WorkoutSession) => s.exercises.map((e) => e.plan!.superset);
/** Does the next set, whatever it is, and skips the rest unless told to keep it. */
const step = (s: WorkoutSession, keepRest = false) => {
  const next = finishSet(s, currentSet(s)!, S, NOW);
  return keepRest ? next : stopRest(next);
};
const steps = (s: WorkoutSession, n: number) => Array.from({ length: n }).reduce<WorkoutSession>((x) => step(x), s);
/** The Lock Screen always names the lift the app would do next. */
const lockScreen = (s: WorkoutSession) => activityFor(s, 'lb').exercise;

describe('which lift shows', () => {
  it('stays on a finished lift while its rest runs, then moves on', () => {
    const resting = step(step(four()), true);
    expect(resting.rest).not.toBeNull();
    expect(shownLift(resting)).toBe(0);
    expect(panelFor(resting, 0)).toMatchObject({
      kind: 'rest',
      logged: [{ exercise: 0, set: 1 }],
      next: { exercise: 1, set: 0 },
    });
    expect(shownLift(stopRest(resting))).toBe(1);
    // Taking off more than is left ends it the same way.
    expect(shownLift(shiftRest(resting, -600, NOW))).toBe(1);
  });

  it('shows a lift the user is looking at, without changing what is next', () => {
    const s = step(four());
    expect(shownLift(s, 'c')).toBe(2);
    expect(currentSet(s)!.exercise).toBe(0);
    expect(shownLift(s, 'gone')).toBe(0);
  });

  it('stays with a lift being looked at after the rest only while it has sets left', () => {
    const s = step(step(four()), true);
    expect(staysAfterRest(s, 'c')).toBe(true);
    expect(staysAfterRest(s, 'a')).toBe(false);
    expect(staysAfterRest(s, null)).toBe(false);
  });

  it('starting another lift ends the rest, and the Lock Screen agrees', () => {
    const s = startLift(step(four(), true), 2);
    expect(s.rest).toBeNull();
    expect(shownLift(s)).toBe(2);
    expect(lockScreen(s)).toBe('c');
    // From there it goes on in order, and comes round to what was left.
    expect(currentSet(steps(s, 2))!.exercise).toBe(3);
    expect(currentSet(steps(s, 4))!.exercise).toBe(0);
  });

  it('a set logged on a lift being looked at makes it the lift being done', () => {
    const s = finishSet(four(), { exercise: 2, set: 0 }, S, NOW);
    expect(currentSet(stopRest(s))).toEqual({ exercise: 2, set: 1 });
  });

  it('opens where it was after a cold start', () => {
    const s = startLift(steps(four(), 1), 3);
    expect(shownLift(JSON.parse(JSON.stringify(s)))).toBe(3);
  });

  it('is done, with effort still to ask, after the last set', () => {
    const s = step(session([exercise('a', [work()])]), true);
    expect(s.rest).toBeNull();
    expect(panelFor(s, shownLift(s))).toEqual({ kind: 'done', logged: [{ exercise: 0, set: 0 }], next: null });
  });

  it('has an empty state', () => {
    expect(panelFor(session([]), shownLift(session([])))).toEqual({ kind: 'empty' });
  });

  it('asks no effort after a warm-up', () => {
    const s = finishSet(session([exercise('a', [{ ...work(), kind: 'warmup' }, work()])]), { exercise: 0, set: 0 }, S, NOW);
    expect(panelFor(s, 0)).toMatchObject({ kind: 'rest', logged: [], next: { exercise: 0, set: 1 } });
  });

  it('opens a finished set again on its own page', () => {
    const s = reopenSet(startLift(steps(four(), 2), 2), { exercise: 0, set: 1 });
    expect(shownLift(s)).toBe(0);
    expect(panelFor(s, 0)).toEqual({ kind: 'set', at: { exercise: 0, set: 1 } });
  });
});

describe('supersets', () => {
  it('a group of three alternates, rests once and asks for all three', () => {
    let s = startLift(trio(), 1);
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      seen.push(shownLift(s));
      expect(s.rest).toBeNull();
      s = finishSet(s, currentSet(s)!, S, NOW);
    }
    expect(seen).toEqual([1, 2, 3]);
    expect(s.rest).not.toBeNull();
    // During the rest the group's first lift already shows.
    expect(shownLift(s)).toBe(1);
    expect(panelFor(s, 1)).toMatchObject({
      kind: 'rest',
      logged: [
        { exercise: 1, set: 0 },
        { exercise: 2, set: 0 },
        { exercise: 3, set: 0 },
      ],
      next: { exercise: 1, set: 1 },
    });
  });

  it('asks only for the lifts that had a set in that round', () => {
    const s = steps(startLift(session([exercise('x', [work()], 'g'), exercise('y', [work(), work()], 'g')]), 0), 3);
    expect(roundOf(s, { exercise: 1, set: 1 })).toEqual([{ exercise: 1, set: 1 }]);
  });

  it('counts as one unit', () => {
    expect(units(trio().exercises)).toEqual([[0], [1, 2, 3], [4]]);
  });

  it('a third lift can join, and splitting frees all of them', () => {
    const two = linkWithNext(four(), 0);
    expect(canJoinNext(two, 0)).toBe(false);
    expect(canJoinNext(two, 1)).toBe(true);
    const three = joinNext(two, 1);
    expect(units(three.exercises)).toEqual([[0, 1, 2], [3]]);
    expect(groups(unlink(three, 1))).toEqual([null, null, null, null]);
    expect(joinNext(four(), 0)).toEqual(four());
  });
});

describe('sorting', () => {
  it('moves a lift and keeps the rest, the last set and the page with it', () => {
    const s = step(four(), true);
    const moved = moveUnit(s, 0, 2);
    expect(names(moved)).toBe('bcad');
    expect(moved.rest).toMatchObject({ afterExercise: 2, endsAt: s.rest!.endsAt });
    expect(moved.lastSet).toEqual({ exercise: 2, set: 0 });
    expect(shownLift(moved)).toBe(2);
    expect(shownLift(moved, 'd')).toBe(3);
  });

  it('what comes next follows the new order', () => {
    const s = moveUnit(steps(four(), 1), 3, 1);
    expect(currentSet(steps(s, 1))!.exercise).toBe(1);
    expect(lockScreen(steps(s, 1))).toBe('d');
  });

  it('a superset moves as one, both ways', () => {
    expect(names(moveUnit(trio(), 1, 0))).toBe('xyzab');
    expect(names(moveUnit(trio(), 0, 1))).toBe('xyzab');
    expect(names(moveLift(trio(), 2, 1))).toBe('abxyz');
    expect(names(moveLift(trio(), 4, -1))).toBe('abxyz');
  });

  it('dropping it where it was, or past the ends, changes nothing', () => {
    const s = four();
    expect(moveUnit(s, 1, 1)).toBe(s);
    expect(moveLift(s, 0, -1)).toBe(s);
    expect(moveLift(s, 3, 1)).toBe(s);
  });
});

describe('machine taken', () => {
  it('does the next lift now and comes back right after it', () => {
    let s = doLater(steps(four(), 1), 0);
    expect(insteadOf(four(), 0)).toBe(1);
    expect(shownLift(s)).toBe(1);
    expect(lockScreen(s)).toBe('b');
    s = steps(s, 2);
    expect(currentSet(s)).toEqual({ exercise: 0, set: 1 });
    // Once done it is an ordinary lift again: c is next, not a.
    s = steps(s, 1);
    expect(s.exercises[0]!.later).toBeUndefined();
    expect(currentSet(s)!.exercise).toBe(2);
  });

  it('puts off the whole superset, and offers nothing when it is all that is left', () => {
    const s = doLater(startLift(pair(), 1), 1);
    expect(s.exercises.map((e) => !!e.later)).toEqual([false, true, true, false]);
    expect(shownLift(s)).toBe(3);
    expect(insteadOf(session([exercise('x', undefined, 'g'), exercise('y', undefined, 'g')]), 0)).toBeNull();
  });

  it('lets go of a set that was open again', () => {
    const s = doLater(reopenSet(steps(four(), 1), { exercise: 0, set: 0 }), 0);
    expect(shownLift(s)).toBe(1);
  });

  it('two lifts can be taken one after the other', () => {
    const s = doLater(doLater(four(), 0), 1);
    expect(shownLift(s)).toBe(2);
    expect(currentSet(steps(s, 2))!.exercise).toBe(0);
  });
});

describe('skip', () => {
  it('moves on, is not counted, and stays in the workout', () => {
    const s = skipLift(four(), 0);
    expect(shownLift(s)).toBe(1);
    expect(setsDone(s)).toEqual({ done: 0, total: 6 });
    expect(liftsLeft(s).map((x) => x.exercise)).toEqual([1, 2, 3]);
    expect(s.exercises).toHaveLength(4);
    expect(panelFor(s, 0)).toMatchObject({ kind: 'skipped', next: { exercise: 1, set: 0 } });
  });

  it('keeps counting the sets already done', () => {
    expect(setsDone(skipLift(steps(four(), 1), 0))).toEqual({ done: 1, total: 7 });
  });

  it('leaves the superset partner to go on alone, with a rest after each set', () => {
    const s = skipLift(startLift(pair(), 1), 1);
    expect(shownLift(s)).toBe(2);
    expect(step(s, true).rest).not.toBeNull();
  });

  it('can be brought back', () => {
    const s = bringBack(skipLift(four(), 0), 0);
    expect(shownLift(s)).toBe(0);
    expect(setsDone(s).total).toBe(8);
  });

  it('skipping the last lift left ends the workout', () => {
    const s = skipLift(steps(session([exercise('a', [work()]), exercise('b')]), 1), 1);
    expect(currentSet(s)).toBeNull();
    expect(panelFor(s, 0).kind).toBe('done');
  });
});

describe('remove and undo', () => {
  const removeLift = (x: WorkoutSession, at: number, now = NOW) => remove(x, at, S, now);
  const busy = () => setNote(setEffort(step(steps(four(), 1), true), { exercise: 0, set: 1 }, 2), 0, 'Feet back');

  it('undo gives back exactly the workout there was', () => {
    const s = busy();
    const { session: out, removed } = removeLift(s, 0);
    expect(names(out)).toBe('bcd');
    expect(out.rest).toBeNull();
    expect(restoreLift(out, removed!, NOW)).toEqual(s);
  });

  it('does not start a rest that would be over by now', () => {
    const s = busy();
    const { session: out, removed } = removeLift(s, 0);
    expect(restoreLift(out, removed!, NOW + 3_600_000)).toEqual({ ...s, rest: null });
  });

  it('keeps a rest that came from another lift', () => {
    const s = step(startLift(four(), 2), true);
    const { session: out } = removeLift(s, 0);
    expect(out.rest).toMatchObject({ afterExercise: 1, endsAt: s.rest!.endsAt });
    expect(shownLift(out)).toBe(1);
  });

  it('goes from the lift being done to the next one, or the one before if it was last', () => {
    const middle = removeLift(startLift(four(), 1), 1).session;
    expect(names(middle)).toBe('acd');
    expect(shownLift(middle)).toBe(1);
    expect(shownAfterRemoval(middle, 1)).toBe('c');
    const last = removeLift(startLift(four(), 3), 3).session;
    expect(shownLift(last)).toBe(2);
    expect(shownAfterRemoval(last, 3)).toBe('c');
    expect(shownAfterRemoval(session([]), 0)).toBeNull();
  });

  it('leaves the superset partner a normal lift', () => {
    for (const at of [1, 2]) {
      const { session: out, removed } = removeLift(startLift(pair(), at), at);
      expect(groups(out)).toEqual([null, null, null]);
      expect(finishSet(out, { exercise: 1, set: 0 }, S, NOW).rest).not.toBeNull();
      expect(groups(restoreLift(out, removed!, NOW))).toEqual([null, 'g', 'g', null]);
    }
  });

  it('starts the rest the partner was waiting for, and undo takes it away again', () => {
    const s = step(startLift(pair(), 1));
    expect(currentSet(s)).toEqual({ exercise: 2, set: 0 });
    const { session: out, removed } = removeLift(s, 2);
    expect(out.rest).toMatchObject({ afterExercise: 1, afterSet: 0 });
    expect(restoreLift(out, removed!, NOW)).toEqual(s);
  });

  it('keeps no copy of the workout', () => {
    const { removed } = removeLift(busy(), 0);
    expect(JSON.parse(JSON.stringify(removed))).toEqual(removed);
    expect(JSON.stringify(removed)).not.toContain('"exercises"');
  });

  it('a rest changed since is left alone', () => {
    const { session: out, removed } = removeLift(step(startLift(four(), 2), true), 0);
    const longer = shiftRest(out, 15, NOW);
    expect(restoreLift(longer, removed!, NOW).rest!.endsAt).toBe(longer.rest!.endsAt);
  });

  it('a rest after a superset round goes on with the partner', () => {
    const s = step(step(startLift(pair(), 1)), true);
    expect(s.rest).toMatchObject({ afterExercise: 2 });
    for (const [at, partner] of [
      [1, 'y'],
      [2, 'x'],
    ] as const) {
      const { session: out, removed } = removeLift(s, at);
      expect(out.rest).toMatchObject({ endsAt: s.rest!.endsAt });
      expect(out.exercises[out.rest!.afterExercise]!.name).toBe(partner);
      expect(currentSet(out)).toEqual({ exercise: 1, set: 1 });
      expect(restoreLift(out, removed!, NOW)).toEqual(s);
    }
  });

  it('a round that already had its rest does not get a second one', () => {
    // Both did set 1 and the rest is over; the partner's turn is next.
    const over = step(step(startLift(pair(), 1)));
    expect(removeLift(over, 1).session.rest).toBeNull();
    expect(removeLift(over, 2).session.rest).toBeNull();
    expect(removeLift(step(step(step(startLift(trio(), 1)))), 2).session.rest).toBeNull();
    // Mid round it was still waiting for the lift that went, so the rest starts now.
    expect(removeLift(step(startLift(pair(), 1)), 2).session.rest).toMatchObject({ afterExercise: 1 });
  });

  it('two of three stay a superset', () => {
    expect(groups(removeLift(trio(), 2).session)).toEqual([null, 'g', 'g', null]);
  });

  it('removes the only lift, and undo brings it back', () => {
    const { session: out, removed } = removeLift(session([exercise('a')]), 0);
    expect(panelFor(out, shownLift(out)).kind).toBe('empty');
    expect(names(restoreLift(out, removed!, NOW))).toBe('a');
  });

  it('after another set was logged, the lift returns without taking over', () => {
    const { session: out, removed } = removeLift(busy(), 0);
    const later = step(out, true);
    const back = restoreLift(later, removed!, NOW);
    expect(names(back)).toBe('abcd');
    expect(back.exercises[0]).toEqual(busy().exercises[0]);
    expect(back.rest).toMatchObject({ afterExercise: 1 });
    expect(back.lastSet).toEqual({ exercise: 1, set: 0 });
    // A second Undo changes nothing.
    expect(restoreLift(back, removed!, NOW)).toBe(back);
  });

  it('two lifts removed one after the other both come back', () => {
    const first = removeLift(busy(), 0);
    const second = removeLift(first.session, 1);
    expect(names(second.session)).toBe('bd');
    const back = restoreLift(restoreLift(second.session, second.removed!, NOW), first.removed!, NOW);
    expect(names(back)).toBe('abcd');
    expect(back.rest).toEqual(busy().rest);
  });

  it('after a small change elsewhere, its rest comes back too', () => {
    const { session: out, removed } = removeLift(busy(), 0);
    const back = restoreLift(addSet(out, 2), removed!, NOW);
    expect(back.rest).toEqual(busy().rest);
    expect(shownLift(back)).toBe(0);
  });

  it('finds its place and its superset again after sorting', () => {
    const { session: out, removed } = removeLift(pair(), 2);
    const back = restoreLift(moveUnit(out, 1, 0), removed!, NOW);
    expect(names(back)).toBe('xyab');
    expect(groups(back)).toEqual(['g', 'g', null, null]);
  });

  it('stays alone when its partner joined another lift since', () => {
    const { session: out, removed } = removeLift(pair(), 1);
    const back = restoreLift(linkWithNext(out, 1), removed!, NOW);
    expect(back.exercises.find((e) => e.name === 'x')!.plan!.superset).toBeNull();
    expect(
      units(back.exercises)
        .map((u) => u.length)
        .sort(),
    ).toEqual([1, 1, 2]);
  });

  it('never makes three of a pair whose other half was linked again since', () => {
    // x and y were linked here, y went, then x was linked with b.
    const linked = linkWithNext(session([exercise('a'), exercise('x'), exercise('y'), exercise('b')]), 1);
    const { session: out, removed } = removeLift(linked, 2);
    const back = restoreLift(linkWithNext(out, 1), removed!, NOW);
    expect(units(back.exercises).map((u) => u.map((i) => back.exercises[i]!.name).join(''))).toEqual(['a', 'xb', 'y']);
    // Untouched, the pair comes back.
    expect(restoreLift(out, removed!, NOW).exercises).toEqual(linked.exercises);
  });

  it('never lands inside a superset', () => {
    const { session: out, removed } = removeLift(four(), 1);
    const back = restoreLift(linkWithNext(out, 0), removed!, NOW);
    expect(names(back)).toBe('acbd');
  });
});

describe('drop sets and sets to failure', () => {
  const s = () => setLastSet(session([exercise('a', [work(205, 7)])]), 0, 'drop', S, 'lb');

  it('drops to about 80%, rounded to the plates, and follows the weight', () => {
    expect(s().exercises[0]!.sets[0]).toMatchObject({ style: 'drop', drop: { weightKg: lb(160), reps: 7 } });
    const heavier = changeWeight(s(), { exercise: 0, set: 0 }, lb(225), S, 'lb');
    expect(heavier.exercises[0]!.sets[0]!.drop!.weightKg).toBeCloseTo(lb(180));
  });

  it('takes two Dones, and rests after the second', () => {
    const one = finishSet(addSet(s(), 0), { exercise: 0, set: 0 }, S, NOW);
    expect(one.rest).toBeNull();
    expect(currentSet(one)).toEqual({ exercise: 0, set: 0 });
    const two = finishSet(changeDrop(one, { exercise: 0, set: 0 }, { reps: 9 }), { exercise: 0, set: 0 }, S, NOW);
    expect(two.exercises[0]!.sets[0]).toMatchObject({ done: true, reps: 7, drop: { reps: 9 } });
    expect(two.exercises[0]!.sets[0]!.dropping).toBeUndefined();
    expect(two.rest).not.toBeNull();
  });

  it('says what each kind of set asks for', () => {
    const goal = (x: WorkoutSession) => formatGoal(x.exercises[0]!.sets[0]!, 'lb');
    expect(goal(s())).toBe('205 × 7, then 160 × max');
    const one = finishSet(s(), { exercise: 0, set: 0 }, S, NOW);
    expect(goal(one)).toBe('160 × max');
    expect(activityFor(one, 'lb').target).toBe('160 × max');
    expect(goal(finishSet(changeDrop(one, { exercise: 0, set: 0 }, { reps: 9 }), { exercise: 0, set: 0 }, S, NOW))).toBe(
      '205 × 7, then 160 × 9',
    );
    const max = setLastSet(session([exercise('a', [work(205, 7)])]), 0, 'failure', S, 'lb');
    expect(goal(max)).toBe('205 × max');
    // What you got is what is logged.
    expect(goal(finishSet(max, { exercise: 0, set: 0 }, S, NOW))).toBe('205 × 7');
    expect(goal(setLastSet(session([exercise('a', [work(null, 7)])]), 0, 'failure', S, 'lb'))).toBe('max reps');
  });

  it('counts the drop as volume only', () => {
    const e = finishSet(finishSet(s(), { exercise: 0, set: 0 }, S, NOW), { exercise: 0, set: 0 }, S, NOW).exercises[0]!;
    const stats = setStats(e.sets);
    expect(stats.volumeKg).toBeCloseTo(lb(205) * 7 + lb(160) * 7);
    expect(stats.heaviestKg).toBeCloseTo(lb(205));
    expect(stats.best!.reps).toBe(7);
  });

  it('can be changed back, but not once it is done', () => {
    expect(setLastSet(s(), 0, null, S, 'lb').exercises[0]!.sets[0]).toEqual(work(205, 7));
    const done = steps(session([exercise('a', [work()])]), 1);
    expect(setLastSet(done, 0, 'failure', S, 'lb')).toBe(done);
  });

  it('two quick taps on Done never log the drop', () => {
    const at = { exercise: 0, set: 0 };
    const one = tapDone(s(), at, 'set', S, NOW)!;
    expect(one.exercises[0]!.sets[0]!.dropping).toBe(true);
    // The second tap was meant for the first part too.
    expect(tapDone(one, at, 'set', S, NOW)).toBe(one);
    expect(tapDone(one, at, 'drop', S, NOW)!.exercises[0]!.sets[0]!.done).toBe(true);
    expect(tapDone(changeDrop(one, at, { reps: null }), at, 'drop', S, NOW)).toBeNull();
  });

  it('comes from the plan when the routine has it', () => {
    const [built] = buildExercises({
      plans: [{ ...planFor(lift('a'), 'a', 3), lastSet: 'failure' }],
      sessions: [],
      unit: 'lb',
      settings: S,
    });
    expect(built!.exercise.sets.map((x) => x.style ?? null).filter(Boolean)).toEqual(['failure']);
  });
});

describe('what was lifted is never lost', () => {
  const at = { exercise: 0, set: 1 };
  /** a: set 1 done, set 2 a drop set. */
  const drop = () => step(setLastSet(four(), 0, 'drop', S, 'lb'));
  /** The first part of the drop set is done, the second is under way. */
  const midDrop = () => finishSet(changeWeight(drop(), at, lb(110), S, 'lb'), at, S, NOW);
  const ended = (s: WorkoutSession) => finishSession(s, [], [], NOW).session;
  const own = (s: WorkoutSession) => s.exercises[0]!.sets;
  /** What the first part of a drop set is saved as: a done set, with no second part. */
  const firstPart = (s: LiftSet) => {
    expect(s).toMatchObject({ weightKg: lb(110), reps: 8, done: true });
    expect(s).not.toHaveProperty('drop');
    expect(s).not.toHaveProperty('dropping');
  };

  it('finishing in the middle of a drop set keeps the part that was lifted', () => {
    const s = ended(midDrop());
    firstPart(own(s)[1]!);
    expect(setStats(own(s)).volumeKg).toBeCloseTo(lb(100) * 8 + lb(110) * 8);
    // A drop set that was not started stays undone.
    expect(own(ended(drop()))[1]).toMatchObject({ done: false });
  });

  it('counts it as something to save, and still as a set left to do', () => {
    const only = finishSet(setLastSet(session([exercise('a', [work()])]), 0, 'drop', S, 'lb'), { exercise: 0, set: 0 }, S, NOW);
    expect(setsKept(only)).toBe(1);
    expect(setsDone(only)).toEqual({ done: 0, total: 1 });
    expect(liftsLeft(only)).toEqual([{ exercise: 0, left: 1 }]);
    expect(setsKept(four())).toBe(0);
  });

  it('swapping in the middle of a drop set keeps it', () => {
    const s = swapLift(midDrop(), 0, [exercise('n')]);
    expect(names(s)).toBe('anbcd');
    expect(s.exercises[0]).toMatchObject({ swappedFor: 'n' });
    expect(own(s)).toHaveLength(2);
    firstPart(own(s)[1]!);
    expect(currentSet(s)).toEqual({ exercise: 1, set: 0 });
    // Open sets go, and a lift with nothing done leaves no trace.
    expect(own(swapLift(step(four()), 0, [exercise('n')]))).toHaveLength(1);
    expect(names(swapLift(four(), 0, [exercise('n')]))).toBe('nbcd');
  });

  it('skipping in the middle of a drop set keeps it', () => {
    const s = skipLift(midDrop(), 0);
    firstPart(own(s)[1]!);
    expect(setsDone(s)).toEqual({ done: 2, total: 8 });
    expect(currentSet(s)!.exercise).toBe(1);
  });

  it('a drop set cut short can be opened and done again as one set', () => {
    const s = finishSet(reopenSet(skipLift(midDrop(), 0), at), at, S, NOW);
    expect(own(s)[1]).toMatchObject({ done: true });
    expect(own(s)[1]).not.toHaveProperty('dropping');
  });

  it('removing it and undoing brings the second part back', () => {
    const { session: out, removed } = remove(midDrop(), 0, S, NOW);
    const back = restoreLift(out, removed!, NOW);
    expect(own(back)[1]).toMatchObject({ dropping: true });
    expect(currentSet(back)).toEqual(at);
  });

  it('making it a normal set half way keeps what was lifted', () => {
    const s = setLastSet(midDrop(), 0, null, S, 'lb');
    expect(currentSet(s)).toEqual(at);
    firstPart(own(ended(s))[1]!);
    // Made a drop set again: that drop was never lifted.
    firstPart(own(ended(setLastSet(s, 0, 'drop', S, 'lb')))[1]!);
  });

  it('a new weight on an earlier set does not change the part already lifted', () => {
    const s = changeWeight(
      reopenSet(finishSet(drop(), at, S, NOW), { exercise: 0, set: 0 }),
      { exercise: 0, set: 0 },
      lb(90),
      S,
      'lb',
    );
    expect(own(s).map((x) => x.weightKg)).toEqual([lb(90), lb(100)]);
  });

  it('a set opened again and left that way is saved with its values', () => {
    const first = { exercise: 0, set: 0 };
    const open = changeWeight(reopenSet(step(four()), first), first, lb(105), S, 'lb');
    expect(own(open)[0]!.done).toBe(false);
    expect(setsKept(open)).toBe(1);
    expect(own(ended(open))[0]).toEqual({ ...work(105), done: true });
    expect(own(ended(open))[1]).toMatchObject({ done: false });
    // Also after going on with another lift, and on a swap or a skip.
    expect(own(ended(startLift(open, 2)))[0]).toMatchObject({ done: true });
    expect(own(swapLift(open, 0, [exercise('n')]))).toEqual([{ ...work(105), done: true }]);
    expect(own(skipLift(open, 0))[0]).toEqual({ ...work(105), done: true });
    // Done again leaves nothing behind; without reps there is nothing to save.
    expect(own(finishSet(open, first, S, NOW))[0]).toEqual({ ...work(105), done: true });
    expect(own(ended({ ...open, exercises: [exercise('a', [{ ...own(open)[0]!, reps: null }])] }))[0]).toMatchObject({
      done: false,
    });
  });

  it('a finished drop set opened again keeps both parts', () => {
    const both = finishSet(changeDrop(midDrop(), at, { reps: 9 }), at, S, NOW);
    const open = reopenSet(both, at);
    expect(own(ended(open))).toEqual(own(both));
    // Also when only its first part was done again.
    expect(own(ended(finishSet(open, at, S, NOW)))).toEqual(own(both));
  });

  it('an earlier set never fills in the weight of one that was lifted without', () => {
    // Set 2 was logged with no weight, set 3 is still empty.
    const s = session([exercise('a', [work(null, null), work(null, 12), work(null, null)])]);
    const open = reopenSet(finishSet(s, at, S, NOW), at);
    for (const lifted of [finishSet(s, at, S, NOW), open]) {
      expect(own(changeWeight(lifted, { exercise: 0, set: 0 }, lb(50), S, 'lb')).map((x) => x.weightKg)).toEqual([
        lb(50),
        null,
        lb(50),
      ]);
    }
  });

  it('opening a set of a skipped lift brings the lift back', () => {
    const skipped = skipLift(step(four()), 0);
    const s = reopenSet(skipped, { exercise: 0, set: 0 });
    expect(s.exercises[0]).not.toHaveProperty('skipped');
    expect(shownLift(s)).toBe(0);
    expect(panelFor(s, 0)).toEqual({ kind: 'set', at: { exercise: 0, set: 0 } });
    expect(setsDone(s)).toEqual({ done: 0, total: 8 });
  });
});

describe('undoing a Done', () => {
  const first = { exercise: 0, set: 0 };
  const ended = (s: WorkoutSession) => finishSession(s, [], [], NOW).session;

  it('puts the set back as it was, and the rest is gone from the Lock Screen too', () => {
    const before = changeWeight(four(), first, lb(105), S, 'lb');
    const resting = setEffort(finishSet(before, first, S, NOW), first, 2);
    const s = undoDone(resting, first);
    expect(s.exercises).toEqual(before.exercises);
    expect(s.rest).toBeNull();
    expect(panelFor(s, shownLift(s))).toEqual({ kind: 'set', at: first });
    expect(activityFor(s, 'lb')).toMatchObject({ exercise: 'a', setLabel: 'Set 1 of 2', restStartedAt: null, restEndsAt: null });
    // It was never lifted, so nothing keeps it.
    expect(setsKept(s)).toBe(0);
    expect(ended(s).exercises[0]!.sets[0]!.done).toBe(false);
    // A second tap changes nothing.
    expect(undoDone(s, first)).toBe(s);
  });

  it('steps a drop set back one part at a time', () => {
    const open = setLastSet(session([exercise('a', [work(205, 7)])]), 0, 'drop', S, 'lb');
    const half = finishSet(open, first, S, NOW);
    const s = undoDone(finishSet(changeDrop(half, first, { reps: 9 }), first, S, NOW), first);
    expect(s.exercises[0]!.sets[0]).toMatchObject({ done: false, dropping: true, reps: 7, drop: { reps: 9 } });
    expect(currentSet(s)).toEqual(first);
    expect(setsKept(s)).toBe(1);
    const whole = undoDone(half, first);
    expect(whole.exercises).toEqual(open.exercises);
    expect(setsKept(whole)).toBe(0);
  });

  it('after a superset round goes back to the lift just logged and leaves its partner', () => {
    const one = step(startLift(pair(), 1));
    const round = step(one, true);
    const s = undoDone(round, { exercise: round.rest!.afterExercise, set: round.rest!.afterSet });
    expect(s.exercises).toEqual(one.exercises);
    expect(s.rest).toBeNull();
    expect(currentSet(s)).toEqual({ exercise: 2, set: 0 });
    expect(shownLift(s)).toBe(2);
  });

  it('goes back to its own lift when another was chosen, put off or skipped since', () => {
    const resting = step(four(), true);
    for (const s of [skipLift(resting, 0), doLater(resting, 0)]) {
      const back = undoDone(s, first);
      expect(currentSet(back)).toEqual(first);
      expect(shownLift(back)).toBe(0);
      expect(back.exercises[0]).not.toHaveProperty('skipped');
    }
  });

  it('does not stay on another page the user was looking at', () => {
    const resting = step(four(), true);
    expect(staysAfterRest(stopRest(resting), 'c')).toBe(true);
    expect(staysAfterRest(undoDone(resting, first), 'c')).toBe(false);
    expect(staysAfterRest(undoDone(resting, first), 'a')).toBe(true);
  });

  it('takes a personal best back', () => {
    const old = ended(
      finishSet(session([exercise('a', [work(100)])], { id: 's0', startedAt: '2026-12-14T10:00:00.000Z' }), first, S, NOW),
    );
    const best = finishSet(session([exercise('a', [work(120), work(100)])]), first, S, NOW);
    expect(sessionPrs([old, ended(best)], ended(best))).toHaveLength(1);
    const s = ended(finishSet(undoDone(best, first), { exercise: 0, set: 1 }, S, NOW));
    expect(sessionPrs([old, s], s)).toEqual([]);
  });

  it('takes a set that was opened again out of the log', () => {
    const s = undoDone(reopenSet(step(four()), first), first);
    expect(s.exercises).toEqual(four().exercises);
    expect(setsKept(s)).toBe(0);
    expect(currentSet(s)).toEqual(first);
  });
});

describe('rest, notes and lighter days', () => {
  it('changes the rest for this workout, within limits', () => {
    expect(changeRest(four(), 0, 5).exercises[0]!.plan!.restSec).toBe(15);
    expect(changeRest(four(), 0, 200).exercises[0]!.plan!.restSec).toBe(200);
    expect(finishSet(changeRest(four(), 0, 45), { exercise: 0, set: 0 }, S, NOW).rest!.endsAt).toBe(
      new Date(NOW + 45_000).toISOString(),
    );
  });

  it('finds the newest note on the lift', () => {
    const past = (id: string, day: string, note?: string) =>
      session([{ ...exercise('a'), ...(note ? { note } : {}) }], {
        id,
        startedAt: `${day}T10:00:00.000Z`,
        endedAt: `${day}T11:00:00.000Z`,
      });
    const log = [past('1', '2026-12-01', 'old'), past('2', '2026-12-08', 'new'), past('3', '2026-12-15')];
    expect(lastNote(log, exercise('a'))).toBe('new');
    expect(lastNote(log, exercise('a'), '2')).toBe('old');
    expect(lastNote(log, exercise('b'))).toBeNull();
    expect(setNote(four(), 0, ' hi ').exercises[0]!.note).toBe('hi');
    // Cleared: the old one does not come back.
    expect(lastNote([...log, past('4', '2026-12-20', '')], exercise('a'))).toBe('new');
    expect(lastNote([...log, { ...setNote(past('4', '2026-12-20'), 0, '  ') }], exercise('a'))).toBeNull();
  });

  it('a lighter day has one set less, never none, and does not count for next time', () => {
    const plans = [planFor(lift('a'), 'a', 4), planFor(lift('b'), 'b', 1)];
    const built = buildExercises({ plans, sessions: [], unit: 'lb', settings: S, lighter: true }).map((b) => b.exercise);
    expect(built.map((e) => e.plan!.sets)).toEqual([3, 1]);
    const topped = exercise(
      'a',
      Array.from({ length: 3 }, () => ({ ...work(200, 8), done: true })),
    );
    const at = { endedAt: '2026-12-21T11:00:00.000Z' };
    const normal = session([topped], { ...at, id: 'n' });
    const light = session([{ ...topped, sets: topped.sets.map((x) => ({ ...x, weightKg: lb(150) })) }], {
      ...at,
      id: 'l',
      startedAt: '2026-12-22T10:00:00.000Z',
      program: { programId: null, routineId: 'r', dayIndex: null, week: null, deload: false, lighter: true },
    });
    const next = buildExercises({ plans: [{ ...plans[0]!, sets: 3 }], sessions: [normal, light], unit: 'lb', settings: S })[0]!;
    expect(next.exercise.sets.at(-1)!.weightKg).toBeCloseTo(lb(205));
  });

  it('finishing forgets the lift that was chosen next', () => {
    expect(finishSession(startLift(four(), 2), [], [], NOW).session.upNext).toBeNull();
  });
});

describe('short names', () => {
  it('reads like the design', () => {
    expect(
      shortNames([
        'Barbell Bench Press',
        'Weighted Pull-Up',
        'Seated Cable Row',
        'Dumbbell Lateral Raise',
        'Cable Tricep Pushdown',
      ]),
    ).toEqual(['Bench', 'Pull-up', 'Row', 'Raise', 'Pushdown']);
    expect(shortNames(['Leg Press', 'Romanian Deadlift'])).toEqual(['Leg press', 'Deadlift']);
  });

  it('tells apart two lifts that would read the same', () => {
    const [a, b] = shortNames(['Barbell Bench Press', 'Incline Barbell Bench Press']);
    expect(a).not.toBe(b);
    expect(b).toBe('Incline bench');
    expect(new Set(shortNames(['Barbell Bench Press', 'Dumbbell Bench Press'])).size).toBe(2);
  });

  it('gives every library lift a name that fits the bar', () => {
    for (const e of LIBRARY) {
      const [short] = shortNames([e.name]);
      expect(short!.length).toBeGreaterThan(1);
      expect(short!.length).toBeLessThanOrEqual(16);
    }
  });
});
