import { blockPhase, blockSets, newBlock, startDeload, upNext, type BlockProgress } from '@/domain/lifting';
import { endBlock } from '@/domain/lifting/programEdit';

import { program, ROUTINES } from './order';

/** The sets of one day in a normal week: 4, 4 and 2. */
const DAY = ROUTINES[0]!.exercises.map((e) => e.sets);
const week = (n: number, done: readonly number[] = []): BlockProgress => ({ ...newBlock(6), week: n, done });
const WEEKS = [1, 2, 3, 4, 5, 6];

describe('a block of 6 weeks', () => {
  it('[PLAN-010] the last week holds half the sets, for every lift', () => {
    expect(blockSets(DAY, week(6))).toEqual([2, 2, 1]);
  });

  it('[PLAN-010] no week before it holds fewer sets than the first', () => {
    const total = (n: number) => blockSets(DAY, week(n)).reduce((a, b) => a + b, 0);
    expect(total(1)).toBe(10);
    expect([2, 3, 4, 5].filter((n) => total(n) < 10)).toEqual([]);
  });

  it.each(WEEKS)('[PLAN-010] Easy week now makes week %s the week with half the sets', (n) => {
    const now = startDeload(week(n, [0]));
    expect(blockPhase(now)).toBe('deload');
    expect(blockSets(DAY, now)).toEqual([2, 2, 1]);
  });

  it.each(WEEKS)('[PLAN-010] after Easy week now in week %s, all of its days are still to do', (n) => {
    const p = program({ kind: 'block', block: startDeload(week(n, [0])) });
    expect(upNext(p, ROUTINES, '2026-12-09')?.routine.name).toBe('Upper');
  });

  it.each(WEEKS)('[PLAN-010] End block in week %s leaves the same days, with their normal sets', (n) => {
    const before = program({ kind: 'block', block: week(n, [0]) });
    const after = endBlock(before);
    expect(after.kind).toBe('rotation');
    expect(after.block).toBeNull();
    expect(after.days).toEqual(before.days);
    expect(blockSets(DAY, after.block)).toEqual([4, 4, 2]);
  });
});
