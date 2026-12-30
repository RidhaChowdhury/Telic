import { available, loadable, newPlace, placeForWorkout, platesAt, rememberChoice, swapsAt, trainAt } from '@/domain/places';
import type { Exercise } from '@/domain/lifting';

import { lift, work, workout } from '../lifting/workout';
import { BENCH, CABLE_FLY, FEW, KILO_HALL } from './gym';

/** GYM-012: everything a workout asks about its place, on a phone where every request fails. */
const realFetch = globalThis.fetch;
const network = jest.fn(async () => {
  throw new TypeError('Network request failed');
});
beforeEach(() => {
  network.mockClear();
  globalThis.fetch = network as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ROW: Exercise = {
  id: 'bent-over-db-row',
  name: 'Dumbbell row',
  liftType: 'two-muscle',
  equipment: 'dumbbell',
  lowerBody: false,
  primaryMuscles: ['latissimus_dorsi'],
  secondaryMuscles: [],
};
const HOME = {
  ...newPlace([], { id: 'garage', name: 'Zottish Garage', kind: 'home', unit: 'lb' }),
  bars: { barbell: 45, trap: 0, ez: 0 },
  plates: FEW,
  dumbbells: { top: 50, step: 5, missing: [] },
};
const PLACES = [HOME, { ...KILO_HALL, usual: false }];

it('[GYM-012] a workout at a saved place knows its equipment, its weights and its swaps without one request', () => {
  const pins = [{ placeId: 'garage', lat: 10.5, lon: -35.5 }];
  const { placeId } = placeForWorkout({
    places: PLACES,
    pins,
    choices: rememberChoice([], ['garage', 'kilo-hall'], 'garage'),
    // GPS works in airplane mode.
    fix: { lat: 10.5, lon: -35.5, accuracyM: 10 },
    last: null,
    picked: null,
    now: '2026-12-30T18:00:00.000Z',
  });
  expect(placeId).toBe('garage');
  expect(available(CABLE_FLY, HOME)).toBe(false);
  expect(swapsAt({ ...ROW, id: 'seated-cable-row', equipment: 'cable' }, HOME, [ROW])).toEqual([ROW]);
  expect(loadable({ weight: 405, unit: 'lb' }, BENCH, HOME)).toEqual({ weight: 340, unit: 'lb' });
  expect(platesAt(340, BENCH, HOME)).toEqual([45, 45, 25, 10, 10, 5, 5, 2.5]);
  const moved = trainAt(workout([lift('Bench', [work({ weightKg: 92.9 })])]), KILO_HALL, 'lb');
  expect(moved.exercises[0]!.sets[0]!.weightKg).toBe(92.5);
  expect(network).not.toHaveBeenCalled();
});
