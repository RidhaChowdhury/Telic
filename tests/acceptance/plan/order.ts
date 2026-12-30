import { planFor, type Exercise, type Program, type Routine } from '@/domain/lifting';

/** An invented split, and the plans that run it. The rules are the ones the app has: `@/domain/lifting` and its `programEdit`. */
const lift = (name: string, sets: number) =>
  planFor(
    {
      id: name,
      name,
      liftType: 'two-muscle',
      equipment: 'dumbbell',
      lowerBody: false,
      primaryMuscles: [],
      secondaryMuscles: [],
    } satisfies Exercise,
    `key-${name}`,
    sets,
  );
const routine = (name: string, order: number, sets: readonly number[] = [4, 4, 2]): Routine => ({
  id: name.toLowerCase(),
  name,
  order,
  exercises: sets.map((n, i) => lift(`${name} ${i + 1}`, n)),
});

export const ROUTINES = ['Upper', 'Lower', 'Push', 'Pull', 'Legs'].map((name, i) => routine(name, i));

export const program = (over: Partial<Program> = {}): Program => ({
  id: 'invented-program',
  name: 'My split',
  kind: 'rotation',
  days: ['upper', 'lower', null, 'push', 'pull', 'legs', null],
  position: 0,
  lastDay: null,
  block: null,
  ...over,
});
