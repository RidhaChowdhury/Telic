import {
  DEFAULT_LIFTING as S,
  newBlock,
  planFor,
  upNext,
  type Exercise,
  type ExercisePlan,
  type Program,
  type Routine,
} from '..';
import {
  endBlock,
  estimateMinutes,
  insertDay,
  moveDay,
  removeDay,
  sessionPreview,
  setBlockWeeks,
  startAnotherBlock,
  startHere,
  weekTotals,
} from '../programEdit';

const ex = (id: string, over: Partial<Exercise> = {}): Exercise => ({
  id,
  name: id,
  liftType: 'isolation',
  equipment: 'cable',
  lowerBody: false,
  primaryMuscles: [],
  secondaryMuscles: [],
  ...over,
});
const plan = (id: string, sets: number, over: Partial<ExercisePlan> = {}): ExercisePlan => ({
  ...planFor(ex(id), id, sets),
  ...over,
});

const names = ['A', 'B', 'C', 'D'];
const routines: Routine[] = names.map((id, order) => ({ id, name: id, order, exercises: [plan(id, 3)] }));
const program = (over: Partial<Program> = {}): Program => ({
  id: 'p',
  name: 'P',
  kind: 'rotation',
  days: ['A', 'B', null, 'C', 'D'],
  position: 3,
  lastDay: null,
  block: null,
  ...over,
});
const upName = (p: Program) => upNext(p, routines, '2026-12-21')?.routine.name;

describe('insertDay', () => {
  it('keeps up next on the same day when a day goes before it', () => {
    const p = insertDay(program(), 1, 'D');
    expect(p.days).toEqual(['A', 'D', 'B', null, 'C', 'D']);
    expect(p.position).toBe(4);
    expect(upName(p)).toBe('C');
  });
  it('leaves the place alone when a day goes after it, or at the end', () => {
    expect(insertDay(program(), 4, null).position).toBe(3);
    expect(insertDay(program(), 99, 'A').days.at(-1)).toBe('A');
  });
  it('moves this week\u2019s ticks with their days', () => {
    const p = insertDay(program({ kind: 'block', block: { weeks: 6, week: 2, done: [0, 3] } }), 2, 'A');
    expect(p.block!.done).toEqual([0, 4]);
  });
  it('fills an empty program', () => {
    const p = insertDay(program({ days: [], position: 0 }), 0, 'A');
    expect(p).toMatchObject({ days: ['A'], position: 0 });
  });
});

describe('removeDay', () => {
  it('keeps up next on the same day when an earlier day goes', () => {
    const p = removeDay(program(), 0);
    expect(p.position).toBe(2);
    expect(upName(p)).toBe('C');
  });
  it('hands up next to the following day when the up-next day is removed', () => {
    const p = removeDay(program(), 3);
    expect(p.days).toEqual(['A', 'B', null, 'D']);
    expect(upName(p)).toBe('D');
  });
  it('wraps to the first day when the last, up-next day is removed', () => {
    const p = removeDay(program({ position: 4 }), 4);
    expect(p.position).toBe(0);
    expect(upName(p)).toBe('A');
  });
  it('leaves the place alone when a later day goes', () => expect(removeDay(program(), 4).position).toBe(3));
  it('drops and shifts block ticks', () => {
    const p = removeDay(program({ kind: 'block', block: { weeks: 6, week: 2, done: [0, 1, 3] } }), 1);
    expect(p.block!.done).toEqual([0, 2]);
  });
  it('ends the block week when the only day left to do is removed', () => {
    const p = removeDay(program({ kind: 'block', days: ['A', 'B', 'C'], block: { weeks: 6, week: 2, done: [0, 2] } }), 1);
    expect(p.block).toEqual({ weeks: 6, week: 3, done: [] });
    expect(upName(p)).toBe('A');
  });
  it('does not end the week when something is still to do, or nothing is left', () => {
    const open = program({ kind: 'block', days: ['A', 'B', 'C'], block: { weeks: 6, week: 2, done: [0] } });
    expect(removeDay(open, 2).block!.week).toBe(2);
    expect(
      removeDay(program({ kind: 'block', days: ['A'], position: 0, block: { weeks: 6, week: 2, done: [] } }), 0).block!.week,
    ).toBe(2);
  });
  it('can empty a program', () =>
    expect(removeDay(program({ days: ['A'], position: 0 }), 0)).toMatchObject({ days: [], position: 0 }));
  it('ignores a day that is not there', () => {
    const p = program();
    expect(removeDay(p, 9)).toBe(p);
  });
});

describe('moveDay', () => {
  it('follows the up-next day when it moves', () => {
    const p = moveDay(program(), 3, 0);
    expect(p.days).toEqual(['C', 'A', 'B', null, 'D']);
    expect(p.position).toBe(0);
    expect(upName(p)).toBe('C');
  });
  it('keeps up next when other days move around it', () => {
    expect(upName(moveDay(program(), 0, 4))).toBe('C');
    expect(moveDay(program(), 0, 4).position).toBe(2);
    expect(upName(moveDay(program(), 4, 1))).toBe('C');
    expect(moveDay(program(), 4, 1).position).toBe(4);
  });
  it('moves ticks with their days', () => {
    const p = moveDay(program({ kind: 'block', block: { weeks: 6, week: 2, done: [0, 3] } }), 0, 3);
    expect(p.days).toEqual(['B', null, 'C', 'A', 'D']);
    expect(p.block!.done).toEqual([3, 2]);
  });
  it('clamps and ignores no-ops', () => {
    const p = program();
    expect(moveDay(p, 2, 2)).toBe(p);
    expect(moveDay(p, 9, 0)).toBe(p);
    expect(moveDay(p, 0, 99).days.at(-1)).toBe('A');
  });
});

describe('startHere', () => {
  it('sets up next', () => expect(upName(startHere(program(), 1))).toBe('B'));
  it('ignores rest days', () => expect(startHere(program(), 2).position).toBe(3));
});

describe('blocks', () => {
  const block = (week: number, weeks = 6): Program => program({ kind: 'block', block: { weeks, week, done: [] } });
  it('never shortens below the current week', () => {
    expect(setBlockWeeks(block(5), 4).block!.weeks).toBe(5);
    expect(setBlockWeeks(block(3), 4).block!.weeks).toBe(4);
  });
  it('stays between 4 and 8 weeks', () => {
    expect(setBlockWeeks(block(1), 2).block!.weeks).toBe(4);
    expect(setBlockWeeks(block(1), 12).block!.weeks).toBe(8);
  });
  it('leaves a finished block alone', () => {
    const p = block(7);
    expect(setBlockWeeks(p, 8)).toBe(p);
  });
  it('starts another block at week 1, as long as the last', () => {
    const p = startAnotherBlock(block(7, 5));
    expect(p).toMatchObject({ kind: 'block', block: { weeks: 5, week: 1, done: [] } });
    expect(startAnotherBlock(program()).block).toEqual(newBlock());
  });
  it('ends into a rotation that keeps its days', () => {
    expect(endBlock(block(2))).toMatchObject({ kind: 'rotation', block: null, days: program().days });
  });
  it('totals each week: 17, 18, 19, 20, 21, then half of week 1', () => {
    expect(weekTotals([4, 3, 3, 3, 2, 2], 6)).toEqual([17, 18, 19, 20, 21, 9]);
    expect(weekTotals([4, 3, 3, 3, 2, 2], 4)).toEqual([17, 18, 19, 9]);
  });
});

describe('estimateMinutes', () => {
  const big = (id: string, sets: number) => plan(id, sets, { liftType: 'compound' });
  it('adds work, set-up, warm-ups and rest, without a rest after the last set', () => {
    // 1 lift, 3 sets, 3 warm-ups: 60 setup + 6 x 40 + 3 x 60 warm-up rest + 2 x 180 rest = 840 s = 14 min, rounded to 15.
    expect(estimateMinutes([big('bench', 3)], [3], S)).toBe(15);
  });
  it('grows with the sets of the week', () => {
    const plans = [big('a', 4), plan('b', 3), plan('c', 3)];
    expect(estimateMinutes(plans, [5, 3, 3], S)).toBeGreaterThanOrEqual(estimateMinutes(plans, [4, 3, 3], S));
    expect(estimateMinutes(plans, [10, 8, 8], S)).toBeGreaterThan(estimateMinutes(plans, [4, 3, 3], S));
  });
  it('uses each lift\u2019s own rest', () => {
    const slow = plan('a', 4, { restSec: 300 });
    expect(estimateMinutes([slow], [4], S)).toBeGreaterThan(estimateMinutes([plan('a', 4)], [4], S));
  });
  it('rests once per round in a superset', () => {
    const apart = [plan('a', 3), plan('b', 3)];
    const linked = apart.map((p) => ({ ...p, superset: 'x' }));
    expect(estimateMinutes(linked, [3, 3], S)).toBeLessThan(estimateMinutes(apart, [3, 3], S));
  });
  it('is 0 with nothing to do, and at least 5 otherwise', () => {
    expect(estimateMinutes([], [], S)).toBe(0);
    expect(estimateMinutes([plan('a', 1)], [1], S)).toBe(5);
  });
});

describe('sessionPreview', () => {
  const push: Routine = { id: 'push', name: 'Push', order: 0, exercises: [4, 3, 3, 3, 2, 2].map((n, i) => plan(`l${i}`, n)) };
  const inBlock = (week: number): Program =>
    program({ kind: 'block', days: ['push'], position: 0, block: { weeks: 6, week, done: [] } });
  it('counts the base sets outside a block', () => {
    expect(sessionPreview(push, program(), S)).toMatchObject({ lifts: 6, sets: 17, counts: [4, 3, 3, 3, 2, 2] });
    expect(sessionPreview(push, null, S).sets).toBe(17);
  });
  it('counts the week of a block, and the deload', () => {
    expect(sessionPreview(push, inBlock(3), S).sets).toBe(19);
    expect(sessionPreview(push, inBlock(6), S).sets).toBe(9);
  });
});
