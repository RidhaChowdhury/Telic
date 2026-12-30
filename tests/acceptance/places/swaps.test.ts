import type { Exercise } from '@/domain/lifting';
import { available, swapsAt } from '@/domain/places';

import { added, BENCH, cableTower, CABLE_FLY, EZ_CURL, HAMMER_CURL, HEX_BAR, type Gym, type Piece } from './gym';

/** GYM-001, the rule behind "No seated cable row here": what can be done at a place, and what to do there instead. */
const lift = (id: string, equipment: string, muscle: string): Exercise => ({
  id,
  name: id.replace(/-/g, ' '),
  liftType: 'two-muscle',
  equipment,
  lowerBody: false,
  primaryMuscles: [muscle],
  secondaryMuscles: [],
});
const LATS = 'latissimus_dorsi';
const CABLE_ROW = lift('seated-cable-row', 'cable', LATS);
/** A lift of the person's own. Like every cable lift that is in no list, it needs a cable tower. */
const OWN = lift('own-cable-row', 'cable', LATS);
/** The same muscle as the cable row, with every kind of equipment, and two for other muscles. */
const LIBRARY = [
  CABLE_ROW,
  OWN,
  lift('bent-over-db-row', 'dumbbell', LATS),
  lift('barbell-row', 'barbell', LATS),
  lift('lat-pulldown', 'cable', LATS),
  lift('chest-supported-machine-row', 'seated_row_machine', LATS),
  lift('smith-machine-bent-over-row', 'smith_machine', LATS),
  lift('one-arm-kettlebell-row', 'kettlebell', LATS),
  lift('superman-row', 'bodyweight', LATS),
  lift('db-bench-press', 'dumbbell', 'pectoralis_major'),
  lift('push-up', 'bodyweight', 'pectoralis_major'),
];
const HOME: Gym = {
  ...added('home', { name: 'Zottish Garage' }),
  bars: { barbell: 0, trap: 0, ez: 0 },
  plates: [],
  dumbbells: { top: 50, step: 5, missing: [] },
};
const offered = (where: Gym | null, exercise = CABLE_ROW, library: readonly Exercise[] = LIBRARY) =>
  swapsAt(exercise, where, library);

describe('home has dumbbells and no seated cable row', () => {
  it('[GYM-001] the cable row cannot be done there, and a dumbbell lift can', () => {
    expect(available(CABLE_ROW, HOME)).toBe(false);
    expect(available(HAMMER_CURL, HOME)).toBe(true);
  });

  it('[GYM-001] only swaps that home has are offered', () => {
    const kit = offered(HOME).map((e) => e.equipment);
    expect(kit.filter((e) => e !== 'dumbbell' && e !== 'bodyweight')).toEqual([]);
    expect(offered(HOME).map((e) => e.id)).toContain('bent-over-db-row');
  });

  it('[GYM-001] every swap is for the same muscle, and none is the lift itself', () => {
    const hall = { ...added('gym'), pieces: [cableTower()] };
    for (const where of [HOME, hall, null]) {
      expect(offered(where).length).toBeGreaterThan(0);
      expect(offered(where).filter((e) => e.primaryMuscles[0] !== LATS || e.id === CABLE_ROW.id)).toEqual([]);
    }
  });

  it('[GYM-001] when home has nothing for it, no swap is offered', () => {
    const noFloor = LIBRARY.filter((e) => e.equipment !== 'bodyweight');
    expect(offered({ ...HOME, dumbbells: null }, CABLE_ROW, noFloor)).toEqual([]);
  });

  it('[GYM-001] a home where nothing was picked has nothing but the floor', () => {
    const empty = added('home');
    const can = LIBRARY.filter((e) => available(e, empty)).map((e) => e.equipment);
    expect(new Set(can)).toEqual(new Set(['bodyweight']));
  });
});

describe('what counts as there', () => {
  const withTower = (state: Piece['state']) => ({ ...HOME, pieces: [cableTower({ state })] });

  it.each([
    ['known', true],
    ['guess', true],
    ['broken', false],
    ['off', false],
  ] as const)('[GYM-001] a cable tower that is marked %s', (state, there) => {
    expect(available(OWN, withTower(state))).toBe(there);
    expect(offered(withTower(state)).includes(OWN)).toBe(there);
  });

  it('[GYM-001] a gym that was just added has cables, until somebody says otherwise', () => {
    expect(available(CABLE_FLY, added('gym'))).toBe(true);
  });

  it('[GYM-001] a bar of 0 is no bar', () => {
    const gym = added('gym');
    const none = { ...gym, bars: { barbell: 0, trap: 0, ez: 0 } };
    expect([BENCH, HEX_BAR, EZ_CURL].filter((e) => available(e, none))).toEqual([]);
    expect(available(EZ_CURL, { ...gym, bars: { ...gym.bars, ez: 25 } })).toBe(true);
  });

  it('[GYM-001] with no place every lift can be done', () => {
    expect([...LIBRARY, BENCH, HAMMER_CURL, HEX_BAR].filter((e) => !available(e, null))).toEqual([]);
  });
});
