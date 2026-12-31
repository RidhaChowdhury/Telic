import type { FoodEntry } from '@/domain/log';

import { alsoWaiting, changed, inHealth, sameAmount, type Logged } from '../writes';

const AT = '2026-12-16T12:00:00.000Z';
const NONE: Logged = { food: [], water: [], weights: [], sessions: [] };
const food = (id: string, more: Partial<FoodEntry> = {}): FoodEntry => ({
  id,
  day: '2026-12-16',
  at: AT,
  meal: 'lunch',
  item: {
    key: 'oats',
    name: 'Oats',
    brand: null,
    servingLabel: '1 bowl',
    perServing: { kcal: 200, proteinG: 10, carbsG: null, fatG: 0 },
    barcode: null,
  },
  quantity: 2,
  source: 'search',
  ...more,
});
const water = (id: string, ml = 250) => ({ id, day: '2026-12-16', at: AT, ml }) as Logged['water'][number];
const weight = (id: string, more = {}) =>
  ({ id, day: '2026-12-16', at: AT, kind: 'weight', value: 80, source: 'typed', ...more }) as Logged['weights'][number];
const session = (more = {}): Logged['sessions'][number] => ({
  id: 's',
  kind: 'run',
  day: '2026-12-16',
  startedAt: AT,
  endedAt: '2026-12-16T13:00:00.000Z',
  run: { distanceKm: 5, durationSec: null },
  ...more,
});
const here = () => true;

describe('what is written', () => {
  it('is all of the food that was eaten, without the numbers nobody knows', () => {
    expect(inHealth({ ...NONE, food: [food('a')] }, 'food:a')).toEqual({
      at: AT,
      amounts: { energy: 400, protein: 20, fat: 0 },
      name: 'Oats',
    });
  });
  it('is a drink, a typed weight and a finished workout', () => {
    const log = { ...NONE, water: [water('d')], weights: [weight('m')], sessions: [session()] };
    expect(inHealth(log, 'water:d')).toEqual({ at: AT, amounts: { water: 250 } });
    expect(inHealth(log, 'measure:m')).toEqual({ at: AT, amounts: { weight: 80 } });
    expect(inHealth(log, 'session:s')).toMatchObject({ activity: 'running', distanceKm: 5 });
  });
  it.each([
    ['a weight that came from Health', { weights: [weight('x', { source: 'health' })] }, 'measure:x'],
    ['a waist', { weights: [weight('x', { kind: 'waist' })] }, 'measure:x'],
    ['a workout that is still going', { sessions: [session({ id: 'x', endedAt: null })] }, 'session:x'],
    ['a workout from another app', { sessions: [session({ id: 'x', importKey: 'k' })] }, 'session:x'],
    ["a day's total of water from before", { water: [water('w2026-12-16')] }, 'water:w2026-12-16'],
    ['something that is not in the log', {}, 'food:x'],
  ])('is not %s', (_, log, id) => {
    expect(inHealth({ ...NONE, ...log }, id)).toBeNull();
    expect(changed(NONE, { ...NONE, ...log }, here)).toEqual({});
  });
});

describe('what waits after a change', () => {
  it('is what was logged here, and not what another phone logged', () => {
    const after = { ...NONE, food: [food('a'), food('b')] };
    expect(changed(NONE, after, (id) => id === 'food:a')).toEqual({ 'food:a': 'new' });
  });
  it('is what changed and what was taken out, from any phone', () => {
    const before = { ...NONE, food: [food('a'), food('b')], water: [water('d')] };
    const after = { ...before, food: [food('a', { quantity: 1 })] };
    expect(changed(before, after, () => false)).toEqual({ 'food:a': 'change', 'food:b': 'change' });
  });
  it('is nothing when only something changed that Health does not have', () => {
    const [before, after] = [
      { ...NONE, food: [food('a')] },
      { ...NONE, food: [food('a', { meal: 'dinner' })] },
    ];
    expect(changed(before, after, here)).toEqual({});
  });
  it('stays new until it is written', () => {
    expect(alsoWaiting({ a: 'new', b: 'change' }, { a: 'change', c: 'new' })).toEqual({ a: 'new', b: 'change', c: 'new' });
  });
});

it('takes a number that went through another unit as the same', () => {
  expect(sameAmount(80, (80 / 0.45359237) * 0.45359237)).toBe(true);
  expect(sameAmount(0, 0)).toBe(true);
  expect(sameAmount(80, 80.1)).toBe(false);
});
