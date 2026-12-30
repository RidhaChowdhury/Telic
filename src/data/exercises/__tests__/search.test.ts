import type { Exercise } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';

import { LIBRARY } from '../library';
import { mainMuscles, MUSCLE_GROUPS, muscleLabel, queryWords, recentLifts, searchExercises, similarLifts } from '../search';

const names = (xs: readonly Exercise[]) => xs.map((e) => e.name);

describe('searchExercises', () => {
  it('"incline" returns every incline lift', () => {
    const all = LIBRARY.filter((e) => /incline/i.test(e.name)).map((e) => e.id);
    const found = searchExercises('incline', LIBRARY).map((e) => e.id);
    expect(all.length).toBeGreaterThan(8);
    expect(all.filter((id) => !found.includes(id))).toEqual([]);
  });

  it('matches every word, in any order', () => {
    expect(names(searchExercises('press incline dumbbell', LIBRARY))).toContain('Incline Dumbbell Press');
    expect(searchExercises('incline zzzz', LIBRARY)).toEqual([]);
  });

  it('knows gym shorthand', () => {
    const has = (q: string, name: string) => expect(names(searchExercises(q, LIBRARY))).toContain(name);
    has('db curl', 'Incline Dumbbell Curl');
    has('bb row', 'Bent-Over Barbell Row');
    has('ohp', 'Barbell Overhead Press');
    has('rdl', 'Romanian Deadlift');
    has('bw squat', 'Bodyweight Squat');
    has('pullup', 'Pull-Up');
    has('pull-up', 'Pull-Up');
    has('pullups', 'Close-Grip Pull-Ups');
    has('tricep pushdown', 'Cable Tricep Pushdown');
    has('triceps pushdown', 'Cable Tricep Pushdown');
    expect(queryWords('DB Bench')).toEqual(['dumbbell', 'bench']);
  });

  it('falls back to muscles and equipment', () => {
    const chest = searchExercises('chest', LIBRARY);
    expect(chest.length).toBeGreaterThan(30);
    expect(names(searchExercises('smith', LIBRARY)).every((n) => /smith/i.test(n))).toBe(true);
  });

  it('ranks exact name, then name starts with, then recents, then compounds', () => {
    expect(searchExercises('pull-up', LIBRARY)[0]!.name).toBe('Pull-Up');
    const starts = searchExercises('incline', LIBRARY);
    expect(starts[0]!.name.toLowerCase().startsWith('incline')).toBe(true);
    const recent = searchExercises('', LIBRARY, { recentIds: ['plank', 'crunches'] });
    expect(recent.slice(0, 2).map((e) => e.id)).toEqual(['plank', 'crunches']);
    const compoundsFirst = searchExercises('', LIBRARY);
    expect(compoundsFirst[0]!.liftType).toBe('compound');
  });

  it('name matches come before muscle-only matches', () => {
    const r = searchExercises('squat', LIBRARY);
    const firstOnlyMuscle = r.findIndex((e) => !/squat/i.test(e.name));
    const lastName = r.map((e) => /squat/i.test(e.name)).lastIndexOf(true);
    expect(firstOnlyMuscle === -1 || firstOnlyMuscle > lastName).toBe(true);
  });

  it('filters by muscle chip and finds custom lifts', () => {
    const custom: Exercise = {
      id: 'custom-1',
      name: 'Zottish Press',
      liftType: 'isolation',
      equipment: 'cable',
      lowerBody: false,
      primaryMuscles: ['pectoralis_major'],
      secondaryMuscles: [],
      custom: true,
    };
    const all = [...LIBRARY, custom];
    expect(names(searchExercises('zottish', all))).toEqual(['Zottish Press']);
    expect(searchExercises('', all, { group: 'chest' }).map((e) => e.id)).toContain('custom-1');
    const legs = searchExercises('', all, { group: 'legs' });
    expect(legs.length).toBeGreaterThan(50);
    expect(legs.map((e) => e.id)).not.toContain('custom-1');
  });

  it('is fast on the full library plus 200 custom lifts', () => {
    const custom: Exercise[] = Array.from({ length: 200 }, (_, i) => ({
      id: `custom-${i}`,
      name: `My incline lift ${i}`,
      liftType: 'isolation',
      equipment: 'dumbbell',
      lowerBody: false,
      primaryMuscles: ['pectoralis_major'],
      secondaryMuscles: [],
      custom: true,
    }));
    const all = [...LIBRARY, ...custom];
    const queries = ['incline', 'db press', 'ohp', 'chest', 'lat pull', 'a'];
    searchExercises('warm', all);
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      for (const q of queries) searchExercises(q, all, { recentIds: ['bench-press'] });
      times.push((performance.now() - start) / queries.length);
    }
    times.sort((a, b) => a - b);
    expect(times[10]!).toBeLessThan(20);
    expect(Math.max(...times)).toBeLessThan(150);
  });
});

describe('muscle names', () => {
  it('names every library muscle without an underscore', () => {
    const ids = new Set(LIBRARY.flatMap((e) => [...e.primaryMuscles, ...e.secondaryMuscles]));
    for (const id of ids) expect(muscleLabel(id)).not.toMatch(/_/);
    for (const e of LIBRARY) expect(mainMuscles(e)).not.toMatch(/_/);
    expect(muscleLabel('some_new_muscle')).toBe('Some new muscle');
  });
  it('puts every library lift under at least one chip', () => {
    const orphan = LIBRARY.filter((e) => MUSCLE_GROUPS.every((g) => searchExercises('', [e], { group: g.id }).length === 0));
    expect(orphan.map((e) => e.name)).toEqual([]);
  });
  it('reads Chest · Triceps', () => {
    expect(mainMuscles({ primaryMuscles: ['pectoralis_major', 'triceps_brachii'] })).toBe('Chest · Triceps');
    expect(mainMuscles({ primaryMuscles: ['gastrocnemius', 'soleus'] })).toBe('Calves');
  });
});

const session = (id: string, startedAt: string, lifts: [string, number, number][], open = false): WorkoutSession => ({
  id,
  kind: 'lift',
  title: 'T',
  day: startedAt.slice(0, 10),
  startedAt,
  endedAt: open ? null : startedAt,
  exercises: lifts.map(([exerciseId, weightKg, reps]) => ({
    name: exerciseId,
    exerciseId,
    sets: [{ weightKg, reps, done: true, kind: 'work' as const }],
  })),
  run: null,
  mobility: null,
  notes: '',
});

describe('recentLifts', () => {
  it('lists finished lifts newest first, once each, with the last best set', () => {
    const r = recentLifts([
      session('a', '2026-12-01T10:00:00Z', [['bench-press', 100, 5]]),
      session('b', '2026-12-08T10:00:00Z', [
        ['bench-press', 105, 5],
        ['squat', 140, 5],
      ]),
      session('c', '2026-12-09T10:00:00Z', [['plank', 0, 1]], true),
    ]);
    expect(r.map((x) => x.exerciseId)).toEqual(['bench-press', 'squat']);
    expect(r[0]!.best).toEqual({ weightKg: 105, reps: 5 });
  });
});

describe('similarLifts', () => {
  const lift = (id: string) => LIBRARY.find((e) => e.id === id)!;
  const bench = lift('bench-press');

  it('offers two lifts for the same main muscle on other equipment', () => {
    const found = similarLifts(bench, LIBRARY);
    expect(found).toHaveLength(2);
    for (const e of found) {
      expect(e.primaryMuscles).toEqual(expect.arrayContaining([...bench.primaryMuscles]));
      expect(e.equipment).not.toBe(bench.equipment);
    }
    expect(names(found)).toContain('Dumbbell Bench Press');
  });

  it('puts one you have done first, and never one already in the workout', () => {
    expect(similarLifts(bench, LIBRARY, { recentIds: ['incline-db-press'] })[0]!.id).toBe('incline-db-press');
    expect(
      similarLifts(bench, LIBRARY, { recentIds: ['incline-db-press'], not: ['incline-db-press'] }).map((e) => e.id),
    ).not.toContain('incline-db-press');
  });

  it('has nothing for a lift with no muscles', () => {
    expect(similarLifts({ ...bench, primaryMuscles: [] }, LIBRARY)).toEqual([]);
  });
});
