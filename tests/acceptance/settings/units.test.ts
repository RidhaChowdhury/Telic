import { changeSetting, listSettings, pickedUnits, pickUnits, readSetting } from '@/domain/settings';

import { FOUR, person } from './table';

/**
 * US and Metric set weight, distance, height, water and temperature together. Neither is marked when these are mixed.
 * Whether they also set energy is a question in docs/build/BLOCKED.md. So no test looks at energy after a tap on them, and
 * where units are set one by one, energy goes with them.
 */
const US = { 'units.weight': 'lb', 'units.distance': 'mi', 'units.height': 'ft_in', 'units.water': 'oz', 'units.temp': 'f' };
const METRIC = { 'units.weight': 'kg', 'units.distance': 'km', 'units.height': 'cm', 'units.water': 'ml', 'units.temp': 'c' };
const EACH = Object.keys(US) as (keyof typeof US)[];
type Changed = Parameters<typeof readSetting>[0];
const units = (changed: Changed) => Object.fromEntries(EACH.map((key) => [key, readSetting(changed, key)]));

describe('US or Metric', () => {
  it('[SET-012] is US on a new install', () => {
    expect(pickedUnits({})).toBe('us');
  });

  it('[SET-012] Metric makes all five metric, and is marked', () => {
    const metric = pickUnits({}, 'metric');
    expect(units(metric)).toEqual(METRIC);
    expect(pickedUnits(metric)).toBe('metric');
  });

  it('[SET-012] with weight alone set back to pounds, the others stay metric and neither is marked', () => {
    const mixed = changeSetting(pickUnits({}, 'metric'), 'units.weight', 'lb');
    expect(units(mixed)).toEqual({ ...METRIC, 'units.weight': 'lb' });
    expect(pickedUnits(mixed)).toBeNull();
  });

  it.each(EACH)('[SET-012] neither is marked when only %s differs from the rest', (key) => {
    expect(pickedUnits(changeSetting({}, key, METRIC[key]))).toBeNull();
    expect(pickedUnits(changeSetting(pickUnits({}, 'metric'), key, US[key]))).toBeNull();
  });

  it('[SET-012] Metric is marked again when the last unit is set to metric by itself', () => {
    const mixed = changeSetting(pickUnits({}, 'metric'), 'units.weight', 'lb');
    expect(pickedUnits(changeSetting(mixed, 'units.weight', 'kg'))).toBe('metric');
    expect(
      pickedUnits(EACH.reduce<Changed>((changed, key) => changeSetting(changed, key, METRIC[key]), { 'units.energy': 'kj' })),
    ).toBe('metric');
  });

  it('[SET-012] each makes mixed units all the same', () => {
    const mixed = changeSetting(pickUnits({}, 'metric'), 'units.weight', 'lb');
    expect(units(pickUnits(mixed, 'metric'))).toEqual(METRIC);
    expect(units(pickUnits(mixed, 'us'))).toEqual(US);
  });

  it('[SET-012] US after Metric leaves the units as they came, with none of them stored', () => {
    const back = pickUnits(pickUnits({}, 'metric'), 'us');
    expect(EACH.filter((key) => key in back)).toEqual([]);
    expect(pickedUnits(back)).toBe('us');
  });

  it('[SET-012] neither changes the week, the clock or anything else, nor what it was given', () => {
    const before = Object.freeze({ 'time.weekStart': 'sunday', 'time.clock': '24_hour', 'water.goal': 3000, 'lift.newer': true });
    expect(pickUnits(before, 'metric')).toMatchObject({ ...before, ...METRIC });
    expect(pickUnits(before, 'us')).toMatchObject(before);
  });

  it('[SET-012] the week and the clock do not say which is marked', () => {
    const others = { 'time.weekStart': 'sunday', 'time.clock': '24_hour' };
    expect(pickedUnits(others)).toBe('us');
    expect(pickedUnits(pickUnits(others, 'metric'))).toBe('metric');
  });

  it('[SET-012] the water goal is read in ounces, then in milliliters, and stays the same amount', () => {
    const goal = (changed: Changed) => listSettings(person(FOUR, changed)).find((row) => row.key === 'water.goal')?.value ?? '';
    expect(goal({})).toBe('96 oz');
    const metric = pickUnits({}, 'metric');
    expect(goal(metric)).toMatch(/^[\d,]+ ml$/);
    expect(Math.abs(Number(goal(metric).replace(/\D/g, '')) - 2839)).toBeLessThanOrEqual(25);
    expect(readSetting(metric, 'water.goal')).toBe(2839);
  });
});
