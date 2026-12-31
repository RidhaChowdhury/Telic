import { findExercise } from '@/data/exercises/library';
import { searchExercises } from '@/data/exercises/search';
import { planFor } from '@/domain/lifting';

import { buildExercise, CREATE_MUSCLES, missing, nameError, type CreateInput } from '../createExercise';

const input: CreateInput = {
  name: '  Incline   cable fly ',
  liftType: 'isolation',
  repMin: 12,
  repMax: 20,
  equipment: 'cable',
  muscle: 'chest',
};
const build = (id: string, change: Partial<CreateInput> = {}) => buildExercise({ ...input, ...change }, id)!;

describe('create exercise', () => {
  it('builds a custom lift whose plan uses its own rep range', () => {
    const e = build('custom-abc');
    expect(e).toMatchObject({
      id: 'custom-abc',
      name: 'Incline cable fly',
      custom: true,
      lowerBody: false,
      repRange: [12, 20],
      liftType: 'isolation',
    });
    expect(planFor(e, 'k')).toMatchObject({ repMin: 12, repMax: 20, exerciseId: 'custom-abc' });
  });
  it('is found by search and by id', () => {
    const e = build('custom-abc');
    expect(searchExercises('incline cable', [e]).map((x) => x.id)).toEqual(['custom-abc']);
    expect(findExercise('custom-abc', [e])).toBe(e);
  });
  it('works out lower body from the muscle', () => {
    expect(CREATE_MUSCLES.filter((m) => build('x', { muscle: m.id }).lowerBody).map((m) => m.label)).toEqual([
      'Quads',
      'Hamstrings',
      'Glutes',
      'Calves',
    ]);
  });
  it('guesses neither the equipment nor the muscle: it names what is missing and builds nothing', () => {
    const bare = { ...input, equipment: null, muscle: null };
    expect(missing(bare, [])).toEqual(['Pick the equipment.', 'Pick the main muscle.']);
    expect(missing({ ...bare, name: ' ' }, [])[0]).toBe('Give it a name.');
    expect(missing(input, [])).toEqual([]);
    expect(buildExercise(bare, 'x')).toBeNull();
    expect(buildExercise({ ...input, equipment: null }, 'x')).toBeNull();
    expect(buildExercise({ ...input, muscle: null }, 'x')).toBeNull();
  });
  it('is under the chips of its muscle and its equipment', () => {
    const e = build('custom-abc');
    expect(searchExercises('', [e], { muscles: ['chest'], kits: ['cable'] })).toEqual([e]);
    expect(searchExercises('', [e], { muscles: ['chest'], kits: ['barbell'] })).toEqual([]);
  });
  it('rejects an empty name or one that exists, in the library or custom', () => {
    const mine = build('custom-abc');
    expect(nameError('   ', [])).toBe('Give it a name.');
    expect(nameError('bench   PRESS'.replace('bench', 'barbell bench'), [])).toMatch(/already exists/);
    expect(nameError('incline cable FLY', [mine])).toMatch(/already exists/);
    expect(nameError('Incline cable fly 2', [mine])).toBeNull();
  });
});
