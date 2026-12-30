import { toKg } from '../../log';
import { DEFAULT_LIFTING, planFor, type Exercise, type ExercisePlan, type Routine } from '..';
import {
  canLink,
  cleanName,
  dropIndex,
  isUntouched,
  link,
  move,
  moveItem,
  normalize,
  remove,
  supersetsValid,
  unlink,
  withRepRange,
  warmupPreview,
  withSets,
} from '../routineEdit';

const ex = (id: string): Exercise => ({
  id,
  name: id,
  liftType: 'isolation',
  equipment: 'cable',
  lowerBody: false,
  primaryMuscles: [],
  secondaryMuscles: [],
});
const plan = (key: string, superset: string | null = null): ExercisePlan => ({ ...planFor(ex(key), key), superset });
const keys = (ps: readonly ExercisePlan[]) => ps.map((p) => p.key).join('');
const groups = (ps: readonly ExercisePlan[]) => ps.map((p) => p.superset ?? '.').join('');

/** Six exercises with a pair at the start, middle or end, and one with none. */
const fixtures: ExercisePlan[][] = [
  ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => plan(k)),
  ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => plan(k, i < 2 ? 'g' : null)),
  ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => plan(k, i === 2 || i === 3 ? 'g' : null)),
  ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => plan(k, i > 3 ? 'g' : null)),
  ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => plan(k, i < 2 ? 'g' : i > 3 ? 'h' : null)),
];

describe('routineEdit', () => {
  it('links two free neighbours and nothing else', () => {
    const base = fixtures[0]!;
    expect(groups(link(base, 1, 'x'))).toBe('.xx...');
    expect(canLink(base, 5)).toBe(false);
    expect(groups(link(base, 5, 'x'))).toBe('......');
    const paired = fixtures[1]!;
    expect(canLink(paired, 1)).toBe(false);
    expect(groups(link(paired, 1, 'x'))).toBe('gg....');
  });

  it('unlinks both halves', () => {
    expect(groups(unlink(fixtures[2]!, 3))).toBe('......');
    expect(groups(unlink(fixtures[4]!, 0))).toBe('....hh');
    expect(groups(unlink(fixtures[0]!, 0))).toBe('......');
  });

  it('keeps every superset valid for every move', () => {
    for (const plans of fixtures) {
      for (let from = 0; from < plans.length; from++) {
        for (let to = 0; to < plans.length; to++) {
          const out = move(plans, from, to);
          expect(out).toHaveLength(plans.length);
          expect([...keys(out)].sort().join('')).toBe('abcdef');
          expect(supersetsValid(out)).toBe(true);
        }
      }
    }
  });

  it('keeps every superset valid for every removal', () => {
    for (const plans of fixtures) {
      for (let i = 0; i < plans.length; i++) {
        const out = remove(plans, i);
        expect(out).toHaveLength(plans.length - 1);
        expect(supersetsValid(out)).toBe(true);
      }
    }
  });

  it('removing half a pair unlinks the other half', () => {
    expect(groups(remove(fixtures[2]!, 2))).toBe('.....');
    expect(groups(remove(fixtures[4]!, 5))).toBe('gg...');
  });

  it('moves a lone exercise past a pair instead of between its halves', () => {
    const plans = fixtures[2]!; // a b [c d] e f
    expect(keys(move(plans, 0, 2))).toBe('bcdaef');
    expect(groups(move(plans, 0, 2))).toBe('.gg...');
    expect(keys(move(plans, 5, 3))).toBe('abfcde');
    expect(groups(move(plans, 5, 3))).toBe('...gg.');
  });

  it('swapping the two halves keeps them linked; moving one away splits the pair', () => {
    const plans = fixtures[1]!;
    expect(groups(move(plans, 0, 1))).toBe('gg....');
    expect(groups(move(plans, 0, 4))).toBe('......');
  });

  it('leaves plans untouched when the index is out of range', () => {
    expect(keys(move(fixtures[0]!, 9, 0))).toBe('abcdef');
    expect(keys(remove(fixtures[0]!, 9))).toBe('abcdef');
  });

  it('normalizes broken groups', () => {
    const broken = [plan('a', 'x'), plan('b'), plan('c', 'x'), plan('d', 'y')];
    expect(groups(normalize(broken))).toBe('....');
  });

  it('reorders any list', () => {
    expect(moveItem([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(moveItem([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3]);
    expect(moveItem([1, 2], 5, 0)).toEqual([1, 2]);
  });

  it('keeps the rep range in order', () => {
    const p = plan('a');
    expect(p).toMatchObject({ repMin: 10, repMax: 16 });
    expect(withRepRange(p, 'min', 18)).toMatchObject({ repMin: 18, repMax: 18 });
    expect(withRepRange(p, 'max', 4)).toMatchObject({ repMin: 4, repMax: 4 });
    expect(withRepRange(p, 'max', 20)).toMatchObject({ repMin: 10, repMax: 20 });
  });

  it('keeps sets between 1 and 10', () => {
    expect(withSets(plan('a'), 0).sets).toBe(1);
    expect(withSets(plan('a'), 11).sets).toBe(10);
  });

  it('removes a new routine only when nothing was added or renamed', () => {
    const r = (name: string, exercises: ExercisePlan[]): Routine => ({ id: 'r', name, exercises, order: 0 });
    expect(isUntouched(r('New routine', []))).toBe(true);
    expect(isUntouched(r('  ', []))).toBe(true);
    expect(isUntouched(r('Arms', []))).toBe(false);
    expect(isUntouched(r('New routine', [plan('a')]))).toBe(false);
    expect(cleanName('  Push   day ')).toBe('Push day');
    expect(cleanName('   ')).toBe('New routine');
  });

  it('previews warm-ups from the last top weight', () => {
    const bench = { equipment: 'barbell' };
    const lb = (n: number) => toKg(n, 'lb');
    expect(warmupPreview(3, lb(225), bench, DEFAULT_LIFTING, 'lb')).toBe('bar × 10, 135 × 5, 190 × 3');
    expect(warmupPreview(3, null, bench, DEFAULT_LIFTING, 'lb')).toBe("Fills in once you've logged a weight");
    expect(warmupPreview(0, lb(225), bench, DEFAULT_LIFTING, 'lb')).toBe('No warm-up sets');
    expect(warmupPreview(2, lb(100), { equipment: 'dumbbell' }, DEFAULT_LIFTING, 'lb')).toBe('30 × 10, 70 × 4');
  });

  it('finds where a dragged row lands', () => {
    const slots = [60, 60, 100, 60];
    expect(dropIndex(0, 20, slots)).toBe(0);
    expect(dropIndex(0, 31, slots)).toBe(1);
    expect(dropIndex(0, 100, slots)).toBe(1);
    expect(dropIndex(0, 111, slots)).toBe(2);
    expect(dropIndex(0, 400, slots)).toBe(3);
    expect(dropIndex(3, -51, slots)).toBe(2);
    expect(dropIndex(2, -100, slots)).toBe(0);
    expect(dropIndex(0, -100, slots)).toBe(0);
  });
});
