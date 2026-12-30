import { findExercise } from '@/data/exercises/library';
import { searchExercises } from '@/data/exercises/search';
import { planFor } from '@/domain/lifting';

import { buildExercise, CREATE_MUSCLES, isLowerBody, nameError } from '../createExercise';

const input = {
  name: '  Incline   cable fly ',
  liftType: 'isolation',
  repMin: 12,
  repMax: 20,
  equipment: 'cable',
  muscleId: 'pectoralis_major',
} as const;

describe('create exercise', () => {
  it('builds a custom lift whose plan uses its own rep range', () => {
    const e = buildExercise(input, 'custom-abc');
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
    const e = buildExercise(input, 'custom-abc');
    expect(searchExercises('incline cable', [e]).map((x) => x.id)).toEqual(['custom-abc']);
    expect(findExercise('custom-abc', [e])).toBe(e);
  });
  it('works out lower body from the muscle', () => {
    expect(CREATE_MUSCLES.filter((m) => isLowerBody(m.id)).map((m) => m.label)).toEqual([
      'Quads',
      'Hamstrings',
      'Glutes',
      'Calves',
    ]);
    expect(buildExercise({ ...input, muscleId: 'quadriceps' }, 'x').lowerBody).toBe(true);
  });
  it('rejects an empty name or one that exists, in the library or custom', () => {
    const mine = buildExercise(input, 'custom-abc');
    expect(nameError('   ', [])).toBe('Give it a name.');
    expect(nameError('bench   PRESS'.replace('bench', 'barbell bench'), [])).toMatch(/already exists/);
    expect(nameError('incline cable FLY', [mine])).toMatch(/already exists/);
    expect(nameError('Incline cable fly 2', [mine])).toBeNull();
  });
});
