import { LIBRARY } from '@/data/exercises/library';

import { buildExercise } from '../createExercise';
import { canCreate, NO_FILTERS, pickerItems } from '../pickerList';

const own = buildExercise(
  { name: 'Zottish fly', liftType: 'isolation', repMin: 10, repMax: 15, equipment: 'cable', muscle: 'chest' },
  'custom-1',
)!;
const all = [...LIBRARY, own];
const recents = [
  { exerciseId: 'custom-1', best: { weightKg: 20, reps: 12 } },
  { exerciseId: 'squat', best: { weightKg: 100, reps: 5 } },
];
const items = (query: string, filters = NO_FILTERS, done = recents) =>
  pickerItems({ query, all, recents: done, filters, unit: 'kg' });
const titles = (list: ReturnType<typeof items>) => list.flatMap((i) => (i.kind === 'header' ? [i.title] : []));
const ids = (list: ReturnType<typeof items>) => list.flatMap((i) => (i.kind === 'row' ? [i.exercise.id] : []));

describe('the list of the picker', () => {
  it('starts with what was done lately and its last best set, then every other lift once', () => {
    const list = items('');
    expect(titles(list)).toEqual(['Recent', 'All lifts']);
    expect(list[1]).toMatchObject({ exercise: own, detail: 'Chest · last 20 × 12' });
    expect(ids(list).slice(0, 2)).toEqual(['custom-1', 'squat']);
    expect(ids(list)).toHaveLength(all.length);
    expect(new Set(list.map((i) => i.key)).size).toBe(list.length);
  });
  it('has no Recent on a new phone, and says Results once something is asked for', () => {
    expect(titles(items('', NO_FILTERS, []))).toEqual(['All lifts']);
    expect(titles(items('cable fly', NO_FILTERS, []))).toEqual(['Results']);
    expect(titles(items('', { muscles: ['back'], kits: [] }, []))).toEqual(['Results']);
  });
  it('filters what was done lately too', () => {
    const list = items('', { muscles: ['chest'], kits: ['cable'] });
    expect(ids(list)).toContain('custom-1');
    expect(ids(list)).toContain('cable-fly');
    expect(ids(list)).not.toContain('squat');
  });
  it('is empty, without a heading, when nothing fits', () => {
    expect(items('zzzz')).toEqual([]);
  });
});

describe('making a lift from the search', () => {
  it('is offered for a name nobody has, and for none', () => {
    expect(canCreate('Zottish press', all)).toBe(true);
    expect(canCreate('', all)).toBe(true);
    expect(canCreate('cable', all)).toBe(true);
  });
  it('is not offered for a name that is there', () => {
    expect(canCreate(' zottish  FLY', all)).toBe(false);
    expect(canCreate('Cable Fly', all)).toBe(false);
  });
});
