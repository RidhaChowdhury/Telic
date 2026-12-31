import { foodUnits, setAmount, switchUnit } from '@/domain/food';
import { entryNutrients } from '@/domain/log';

import { food, OLIVE_OIL, POPCORN, YOGURT } from './food';

/**
 * The amount in the food panel. `value` is the number on screen, in `unit`: 'serving' (the food's own unit, here a
 * cup), 'g' or 'oz'. `quantity` is what a FoodEntry keeps, always in servings. A food may offer more units, such as
 * a container, in any order.
 */
const OZ_IN_G = 28.3495;
const kcal = (item: typeof YOGURT, amount: { quantity: number }) => entryNutrients({ item, quantity: amount.quantity }).kcal;

describe('cups and grams', () => {
  const foods = [YOGURT, OLIVE_OIL, POPCORN];
  const cases = foods.flatMap((item) => [0.25, 0.33, 1, 1.5, 2.75, 20].map((cups) => [item.name, cups, item] as const));

  it.each(cases)('[FOOD-005] %s: %s cups keeps its calories in grams', (_, cups, item) => {
    const typed = setAmount(item, cups, 'serving');
    const inGrams = switchUnit(item, typed, 'g');
    expect(inGrams.unit).toBe('g');
    expect(Math.abs(kcal(item, inGrams) - cups * item.perServing.kcal)).toBeLessThanOrEqual(1);
  });

  it.each(cases)('[FOOD-005] %s: %s cups is the same amount again after grams', (_, cups, item) => {
    const back = switchUnit(item, switchUnit(item, setAmount(item, cups, 'serving'), 'g'), 'serving');
    expect(back.unit).toBe('serving');
    expect(back.value).toBeCloseTo(cups, 6);
    expect(Math.abs(kcal(item, back) - cups * item.perServing.kcal)).toBeLessThanOrEqual(1);
  });

  it('[FOOD-005] 1.5 cups of yogurt reads as 340 grams', () => {
    const inGrams = switchUnit(YOGURT, setAmount(YOGURT, 1.5, 'serving'), 'g');
    expect(Math.abs(inGrams.value - 340)).toBeLessThanOrEqual(0.5);
  });

  it('[FOOD-005] changing the unit twenty times does not move the amount', () => {
    let amount = setAmount(POPCORN, 0.33, 'serving');
    for (let i = 0; i < 20; i += 1) {
      amount = switchUnit(POPCORN, amount, 'g');
      amount = switchUnit(POPCORN, amount, 'oz');
      amount = switchUnit(POPCORN, amount, 'serving');
    }
    expect(amount.value).toBeCloseTo(0.33, 6);
  });
});

describe('an amount typed in grams or ounces', () => {
  it('[FOOD-005] 200 g is 200 g of the food', () => {
    const typed = setAmount(YOGURT, 200, 'g');
    expect(typed).toMatchObject({ value: 200, unit: 'g' });
    expect(kcal(YOGURT, typed)).toBeCloseTo((170 * 200) / 226.67, 3);
  });

  it('[FOOD-005] 6 oz is about 170 g, and 6 oz again after grams', () => {
    const inGrams = switchUnit(YOGURT, setAmount(YOGURT, 6, 'oz'), 'g');
    expect(Math.abs(inGrams.value - 6 * OZ_IN_G)).toBeLessThanOrEqual(0.5);
    expect(switchUnit(YOGURT, inGrams, 'oz').value).toBeCloseTo(6, 6);
  });

  it('[FOOD-005] picking the unit it is already in changes nothing', () => {
    const typed = setAmount(YOGURT, 200, 'g');
    expect(switchUnit(YOGURT, typed, 'g')).toEqual(typed);
  });

  it('[FOOD-005] 0 stays 0 in every unit', () => {
    const inGrams = switchUnit(YOGURT, setAmount(YOGURT, 0, 'serving'), 'g');
    expect(inGrams).toMatchObject({ value: 0, quantity: 0 });
    expect(switchUnit(YOGURT, inGrams, 'serving')).toMatchObject({ value: 0, quantity: 0 });
  });
});

describe('which units a food offers', () => {
  it('[FOOD-005] grams and ounces are offered, beside its own unit, when the weight is known', () => {
    expect(foodUnits(YOGURT)).toEqual(expect.arrayContaining(['serving', 'g', 'oz']));
  });

  it.each([null, 0])('[FOOD-005] with a weight of %s, its own unit is offered, and grams and ounces are not', (grams) => {
    const units = foodUnits(food('Burrito bowl', '1 bowl', grams, { kcal: 705 }));
    expect(units).toContain('serving');
    expect(units).not.toContain('g');
    expect(units).not.toContain('oz');
  });

  it.each([null, 0])('[FOOD-005] with a weight of %s, asking for grams leaves the amount as it was', (grams) => {
    const bowl = food('Burrito bowl', '1 bowl', grams, { kcal: 705 });
    const typed = setAmount(bowl, 1.5, 'serving');
    expect(switchUnit(bowl, typed, 'g')).toEqual(typed);
  });
});
