import type { FoodItem } from '../../log';
import { dayHeadline, dayNumbers, dayTotals, foodUnits, loggedAt, macroTargets, setAmount, switchUnit } from '..';

const item = (per: Partial<FoodItem['perServing']>, gramsPerServing: number | null = null) => ({
  key: 'own:1',
  name: 'Rice',
  brand: null,
  servingLabel: '1 cup',
  perServing: { kcal: 100, proteinG: null, carbsG: null, fatG: null, ...per },
  barcode: null,
  gramsPerServing,
});
const ate = (per: Partial<FoodItem['perServing']>) => ({ item: item(per), quantity: 1 });
const TARGET = { kcal: 2000, proteinG: 100, carbsG: 275, fatG: 60 };

describe('a macro that no food of the day gives', () => {
  it('is unknown, not 0, and nothing is said about what is left of it', () => {
    const day = dayNumbers(dayTotals([ate({ carbsG: 20 }), ate({})]), TARGET);
    expect(day.proteinG).toEqual({ eaten: null, target: 100, left: null });
    expect(day.fatG).toEqual({ eaten: null, target: 60, left: null });
    expect(day.carbsG).toEqual({ eaten: 20, target: 275, left: 255 });
    expect(day.kcal).toEqual({ eaten: 200, target: 2000, left: 1800 });
  });

  it('is known once one food gives it, also when that is 0', () => {
    expect(dayNumbers(dayTotals([ate({}), ate({ proteinG: 0 })]), TARGET).proteinG.eaten).toBe(0);
  });

  it('is 0 on a day with nothing logged', () => {
    expect(dayNumbers(dayTotals([]), TARGET).proteinG).toEqual({ eaten: 0, target: 100, left: 100 });
  });
});

describe('the headline', () => {
  it('without a target says what was eaten', () => {
    expect(dayHeadline(dayTotals([ate({ kcal: 1340.4 })]), null)).toBe('1,340 kcal eaten');
    expect(dayHeadline(dayTotals([]), null)).toBe('0 kcal eaten');
  });

  it('is the same whatever order the foods were logged in', () => {
    const foods = [0.1, 0.7, 0.3, 0.2, 0.2, 100].map((kcal) => ate({ kcal }));
    const shown = [foods, [...foods].reverse()].map((day) => dayHeadline(dayTotals(day), TARGET));
    expect(shown).toEqual(['1,898 kcal left', '1,898 kcal left']);
  });
});

describe('the target', () => {
  it('gives fat up first when protein leaves too little, and never goes below 0', () => {
    expect(macroTargets(1200, 250)).toEqual({ kcal: 1200, proteinG: 250, carbsG: 1, fatG: 22 });
    expect(macroTargets(1200, 400)).toEqual({ kcal: 1200, proteinG: 400, carbsG: 0, fatG: 0 });
  });
});

describe('an amount', () => {
  const rice = item({}, 226.67);

  it('typed in a unit reads back as it was typed', () => {
    for (const [value, unit, other] of [
      [12.25, 'g', 'oz'],
      [5.25, 'oz', 'g'],
      [0.333, 'serving', 'g'],
    ] as const) {
      expect(switchUnit(rice, switchUnit(rice, setAmount(rice, value, unit), other), unit).value).toBe(value);
    }
  });

  it('that was worked out has no long tail', () => {
    expect(switchUnit(rice, setAmount(rice, 200, 'g'), 'serving').value).toBe(0.88);
    expect(switchUnit(rice, setAmount(rice, 2.75, 'serving'), 'g').value).toBe(623.3);
  });

  it('is never more than an entry can hold', () => {
    expect(setAmount(rice, 1e6, 'serving')).toEqual({ value: 1000, unit: 'serving', quantity: 1000 });
    expect(setAmount(rice, 1e6, 'g')).toEqual({ value: 226670, unit: 'g', quantity: 1000 });
  });

  it.each([-1, NaN])('of %s is nothing', (value) => {
    expect(setAmount(rice, value, 'g')).toEqual({ value: 0, unit: 'g', quantity: 0 });
  });

  it('in grams counts nothing when nobody weighed the food', () => {
    expect(foodUnits(item({}))).toEqual(['serving']);
    expect(setAmount(item({}), 200, 'g')).toEqual({ value: 0, unit: 'serving', quantity: 0 });
  });
});

describe('the time', () => {
  it('that has passed is kept, and one ahead becomes now', () => {
    const now = new Date('2026-12-30T15:10:20.000Z');
    expect(loggedAt('2026-12-30', '15:10', now)).toBe('2026-12-30T15:10:00.000Z');
    expect(loggedAt('2026-12-30', '15:15', now)).toBe(now.toISOString());
  });
});
