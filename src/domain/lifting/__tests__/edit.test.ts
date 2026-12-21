import { toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '../../log';
import {
  addSet,
  changeReps,
  changeWarmups,
  changeWeight,
  linkWithNext,
  moveExercise,
  removeExercise,
  removeLastSet,
  removeSet,
  setEffort,
  unlink,
} from '../edit';
import { currentSet, DEFAULT_LIFTING as S, finishSet, planFor, type Exercise } from '..';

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
const work = (w: number | null, reps: number | null, done = false): LiftSet => ({ weightKg: w === null ? null : lb(w), reps, done, kind: 'work', rir: null });
const exercise = (id: string, sets: LiftSet[], superset: string | null = null): LiftExercise => ({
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
const four = () => [work(225, 8), work(225, 8), work(225, 8), work(225, 7)];

describe('addSet and removeSet', () => {
  it('adds a set that copies the last one', () => {
    const s = addSet(session([exercise('bench', four())]), 0);
    expect(s.exercises[0]!.sets).toHaveLength(5);
    expect(s.exercises[0]!.sets[4]).toMatchObject({ weightKg: lb(225), reps: 7, done: false });
    // The plan keeps what was planned, so the summary can ask about the extra set.
    expect(s.exercises[0]!.plan!.sets).toBe(4);
  });

  it('removes the last work set, not a warm-up', () => {
    const sets = [{ ...work(95, 5), kind: 'warmup' as const }, ...four()];
    const s = removeLastSet(session([exercise('bench', sets)]), 0);
    expect(s.exercises[0]!.sets).toHaveLength(4);
    expect(s.exercises[0]!.sets[0]!.kind).toBe('warmup');
    expect(s.exercises[0]!.plan!.sets).toBe(sets.length);
  });

  it('keeps the only work set', () => {
    const s = session([exercise('bench', [work(225, 8)])]);
    expect(removeSet(s, 0, 0)).toBe(s);
  });

  it('moves the rest and last set back when an earlier set goes', () => {
    const s0 = finishSet(session([exercise('bench', four())]), { exercise: 0, set: 2 }, S, NOW);
    const s = removeSet(s0, 0, 0);
    expect(s.rest).toMatchObject({ afterExercise: 0, afterSet: 1 });
    expect(s.lastSet).toEqual({ exercise: 0, set: 1 });
  });

  it('clears the rest when the set it came from goes', () => {
    const s0 = finishSet(session([exercise('bench', four())]), { exercise: 0, set: 1 }, S, NOW);
    const s = removeSet(s0, 0, 1);
    expect(s.rest).toBeNull();
    expect(s.lastSet).toBeNull();
  });

  it('leaves the rest alone when a later set goes', () => {
    const s0 = finishSet(session([exercise('bench', four())]), { exercise: 0, set: 0 }, S, NOW);
    const s = removeSet(s0, 0, 3);
    expect(s.rest).toEqual(s0.rest);
    expect(s.lastSet).toEqual({ exercise: 0, set: 0 });
  });
});

describe('removeExercise and moveExercise', () => {
  const three = () => session([exercise('a', four()), exercise('b', four()), exercise('c', four())]);

  it('shifts the rest when an earlier exercise is removed', () => {
    const s0 = finishSet(three(), { exercise: 2, set: 0 }, S, NOW);
    const s = removeExercise(s0, 0);
    expect(s.exercises.map((e) => e.name)).toEqual(['b', 'c']);
    expect(s.rest).toMatchObject({ afterExercise: 1, afterSet: 0 });
    expect(s.lastSet).toEqual({ exercise: 1, set: 0 });
  });

  it('clears the rest when its exercise is removed', () => {
    const s = removeExercise(finishSet(three(), { exercise: 1, set: 0 }, S, NOW), 1);
    expect(s.rest).toBeNull();
    expect(s.lastSet).toBeNull();
  });

  it('follows the exercise when it moves', () => {
    const s = moveExercise(finishSet(three(), { exercise: 1, set: 0 }, S, NOW), 1, -1);
    expect(s.exercises.map((e) => e.name)).toEqual(['b', 'a', 'c']);
    expect(s.rest).toMatchObject({ afterExercise: 0 });
    expect(s.lastSet).toEqual({ exercise: 0, set: 0 });
  });

  it('updates the exercise it swapped with', () => {
    const s = moveExercise(finishSet(three(), { exercise: 0, set: 0 }, S, NOW), 1, -1);
    expect(s.rest).toMatchObject({ afterExercise: 1 });
  });

  it('does not move past the ends', () => {
    const s = three();
    expect(moveExercise(s, 0, -1)).toBe(s);
    expect(moveExercise(s, 2, 1)).toBe(s);
  });

  it('dissolves a superset when one of its pair is removed', () => {
    const s = removeExercise(linkWithNext(three(), 0), 1);
    expect(s.exercises.map((e) => e.plan!.superset)).toEqual([null, null]);
  });
});

describe('superset links', () => {
  const pair = () => session([exercise('a', [work(100, 8), work(100, 8)]), exercise('b', [work(50, 12), work(50, 12)]), exercise('c', [work(30, 12)])]);

  it('links an exercise with the next one', () => {
    const s = linkWithNext(pair(), 0);
    const g = s.exercises.map((e) => e.plan!.superset);
    expect(g[0]).not.toBeNull();
    expect(g[1]).toBe(g[0]);
    expect(g[2]).toBeNull();
  });

  it('alternates the linked pair', () => {
    let s = linkWithNext(pair(), 0);
    s = finishSet(s, { exercise: 0, set: 0 }, S, NOW);
    expect(s.rest).toBeNull();
    expect(currentSet(s)).toEqual({ exercise: 1, set: 0 });
    s = finishSet(s, { exercise: 1, set: 0 }, S, NOW);
    expect(s.rest).not.toBeNull();
    expect(currentSet(s)).toEqual({ exercise: 0, set: 1 });
  });

  it('unlinks both', () => {
    const s = unlink(linkWithNext(pair(), 0), 1);
    expect(s.exercises.map((e) => e.plan!.superset)).toEqual([null, null, null]);
  });

  it('moves a link to a new partner without leaving a stray', () => {
    const s = linkWithNext(linkWithNext(pair(), 0), 1);
    expect(s.exercises.map((e) => e.plan!.superset !== null)).toEqual([false, true, true]);
  });

  it('does nothing for the last exercise', () => {
    const s = pair();
    expect(linkWithNext(s, 2)).toBe(s);
  });
});

describe('changeWeight', () => {
  it('moves later open sets that had the same weight', () => {
    const s = session([exercise('bench', [work(225, 8, true), work(225, 8), work(225, 8), work(205, 8)])]);
    const out = changeWeight(s, { exercise: 0, set: 1 }, lb(235), S, 'lb');
    expect(out.exercises[0]!.sets.map((x) => x.weightKg)).toEqual([lb(225), lb(235), lb(235), lb(205)]);
  });

  it('never changes a finished set or an earlier one', () => {
    const s = session([exercise('bench', [work(225, 8), work(225, 8, true), work(225, 8)])]);
    const out = changeWeight(s, { exercise: 0, set: 0 }, lb(230), S, 'lb');
    expect(out.exercises[0]!.sets.map((x) => x.weightKg)).toEqual([lb(230), lb(225), lb(230)]);
  });

  it('fills the empty sets after the first weight of a new lift', () => {
    const s = session([exercise('bench', [work(null, 8), work(null, 8), work(null, 8)])]);
    const out = changeWeight(s, { exercise: 0, set: 0 }, lb(135), S, 'lb');
    expect(out.exercises[0]!.sets.map((x) => x.weightKg)).toEqual([lb(135), lb(135), lb(135)]);
  });

  it('does not touch the work sets when a warm-up changes', () => {
    const sets: LiftSet[] = [{ ...work(95, 5), kind: 'warmup' }, { ...work(95, 5), kind: 'warmup' }, work(95, 8)];
    const out = changeWeight(session([exercise('bench', sets)]), { exercise: 0, set: 0 }, lb(65), S, 'lb');
    expect(out.exercises[0]!.sets.map((x) => x.weightKg)).toEqual([lb(65), lb(95), lb(95)]);
  });
});

describe('changeReps and setEffort', () => {
  it('sets reps on one set', () => {
    const out = changeReps(session([exercise('bench', four())]), { exercise: 0, set: 3 }, 9, S, 'lb');
    expect(out.exercises[0]!.sets.map((x) => x.reps)).toEqual([8, 8, 8, 9]);
  });

  it('sets and clears effort', () => {
    const s = session([exercise('bench', four())]);
    const on = setEffort(s, { exercise: 0, set: 1 }, 2);
    expect(on.exercises[0]!.sets[1]!.rir).toBe(2);
    expect(setEffort(on, { exercise: 0, set: 1 }, null).exercises[0]!.sets[1]!.rir).toBeNull();
  });
});

describe('changeWarmups', () => {
  const warm = (done = false): LiftSet => ({ ...work(95, 5, done), kind: 'warmup' });

  it('keeps the current set when warm-ups are added before it', () => {
    const e = exercise('bench', [work(225, 8, true), work(225, 8), work(225, 8)]);
    const s0 = finishSet(session([e]), { exercise: 0, set: 0 }, S, NOW);
    const s = changeWarmups(s0, 0, 2, S, 'lb');
    expect(s.exercises[0]!.sets.filter((x) => x.kind === 'warmup')).toHaveLength(2);
    expect(s.rest).toMatchObject({ afterExercise: 0, afterSet: 2 });
    expect(s.lastSet).toEqual({ exercise: 0, set: 2 });
    // The new warm-ups are open, so they come up next.
    expect(currentSet(s)).toEqual({ exercise: 0, set: 0 });
  });

  it('keeps the current set when warm-ups are taken away', () => {
    const e = exercise('bench', [warm(true), warm(), warm(), work(225, 8, true), work(225, 8)]);
    const s0 = finishSet(session([e]), { exercise: 0, set: 3 }, S, NOW);
    const s = changeWarmups(s0, 0, 0, S, 'lb');
    // The warm-up that was done stays.
    expect(s.exercises[0]!.sets.map((x) => x.kind)).toEqual(['warmup', 'work', 'work']);
    expect(s.lastSet).toEqual({ exercise: 0, set: 1 });
    expect(currentSet(s)).toEqual({ exercise: 0, set: 2 });
  });

  it('clears the rest that came from a warm-up that was removed', () => {
    const e = exercise('bench', [warm(true), warm(), work(225, 8)]);
    const s0 = finishSet(session([e]), { exercise: 0, set: 0 }, S, NOW);
    // Reopen as if the done warm-up were the one removed: the second warm-up is not done, so asking for 0 keeps only the first.
    const s = changeWarmups(s0, 0, 1, S, 'lb');
    expect(s.exercises[0]!.sets.map((x) => x.kind)).toEqual(['warmup', 'work']);
    expect(s.rest).toMatchObject({ afterSet: 0 });
  });
});
