import { STARTER_IDS, starterProgram } from '@/domain/lifting';

import { LIBRARY, libraryExercise } from '../library';

describe('exercise library', () => {
  it('has a picture and main muscles for every lift', () => {
    const bare = LIBRARY.filter((e) => e.primaryMuscles.length === 0 || (e as unknown as { poses: string[] }).poses.length === 0);
    expect(LIBRARY.length).toBeGreaterThan(580);
    expect(bare).toEqual([]);
  });
  it('knows every lift in the starter split', () => {
    expect(STARTER_IDS.filter((id) => !libraryExercise(id))).toEqual([]);
    let n = 0;
    const { routines } = starterProgram(libraryExercise, () => `id${n++}`);
    expect(routines.map((r) => r.exercises.reduce((a, e) => a + e.sets, 0))).toEqual([17, 16, 17, 17, 15]);
  });
});
