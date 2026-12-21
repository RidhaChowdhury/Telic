import type { WorkoutSession } from '@/domain/log';

import { libraryExercise } from '../library';
import { ALIAS_IDS, linkOldLifts, matchLibrary } from '../match';

const id = (name: string) => matchLibrary(name)?.id ?? null;

describe('matchLibrary', () => {
  it('points every alias at a real lift', () => {
    expect(ALIAS_IDS.filter((x) => !libraryExercise(x))).toEqual([]);
  });

  it('knows the usual names', () => {
    expect(id('Back squat')).toBe('squat');
    expect(id('Bench press')).toBe('bench-press');
    expect(id('Deadlift')).toBe('deadlift');
    expect(id('Overhead press')).toBe('ohp');
    expect(id('Barbell row')).toBe('barbell-row');
    expect(id('Pull-up')).toBe('pull-up');
    expect(id('pull ups')).toBe('pull-up');
    expect(id('Romanian deadlift')).toBe('romanian-deadlift');
    expect(id('Incline dumbbell press')).toBe('incline-db-press');
    expect(id('Lat pulldown')).toBe('lat-pulldown');
    expect(id('Leg press')).toBe('leg-press');
  });

  it('reads MacroFactor, Hevy and Strong styles', () => {
    expect(id('Bench Press (Barbell)')).toBe('bench-press');
    expect(id('Bench Press (Dumbbell)')).toBe('db-bench-press');
    expect(id('Lateral Raise (Dumbbell)')).toBe('lateral-raise');
    expect(id('Lateral Raise (Cable)')).toBe('cable-lateral-raise');
    expect(id('Squat (Barbell)')).toBe('squat');
    expect(id('Overhead Press (Barbell)')).toBe('ohp');
    expect(id('Incline Bench Press (Dumbbell)')).toBe('incline-db-press');
    expect(id('Incline Bench Press (Barbell)')).toBe('incline-bench-press');
    expect(id('Romanian Deadlift (Barbell)')).toBe('romanian-deadlift');
    expect(id('Lat Pulldown (Cable)')).toBe('lat-pulldown');
    expect(id('Triceps Pushdown (Cable)')).toBe('tricep-pushdown');
    expect(id('Bicep Curl (Dumbbell)')).toBe('bicep-curl');
    expect(id('Pull Up (Bodyweight)')).toBe('pull-up');
    expect(id('Leg Press (Machine)')).toBe('leg-press');
    expect(id('  BENCH   PRESS ')).toBe('bench-press');
  });

  it('never guesses', () => {
    expect(matchLibrary('Wombat curl')).toBeNull();
    expect(matchLibrary('Bench Press (Smith Machine Thing)')).toBeNull();
    expect(matchLibrary('Shoulder Press')).toBeNull();
    expect(matchLibrary('')).toBeNull();
    expect(matchLibrary('Squat (Dumbbell Hack)')).toBeNull();
  });
});

const base = (exercises: WorkoutSession['exercises']): WorkoutSession => ({
  id: 's',
  kind: 'lift',
  title: 'Upper',
  day: '2026-12-01',
  startedAt: '2026-12-01T10:00:00Z',
  endedAt: '2026-12-01T11:00:00Z',
  exercises,
  run: null,
  mobility: null,
  notes: '',
});

describe('linkOldLifts', () => {
  it('returns only sessions that gained an id, keeping names and sets', () => {
    const sets = [{ weightKg: 100, reps: 5, done: true }];
    const changed = base([
      { name: 'Bench press', sets },
      { name: 'Wombat curl', sets },
      { name: 'Squat', exerciseId: 'custom-1', sets },
    ]);
    const same = base([{ name: 'Wombat curl', sets }]);
    const out = linkOldLifts([changed, { ...same, id: 'x' }]);
    expect(out).toHaveLength(1);
    expect(out[0]!.exercises.map((e) => [e.name, e.exerciseId])).toEqual([
      ['Bench press', 'bench-press'],
      ['Wombat curl', undefined],
      ['Squat', 'custom-1'],
    ]);
    expect(linkOldLifts(out)).toEqual([]);
  });
});
