import { readFileSync } from 'fs';
import { join } from 'path';

import { buildIndex, searchLine } from '@/domain/food';

/**
 * docs/specs/food-search: the foods and the 72 typed lines. The fixture's person logs yogurt, bowls and shakes.
 * searchLine gives one piece for each food in the line, with its results best first. `amount` and `unit` are what the
 * row shows: grams or ounces when it is weighed that way, else the food's own unit.
 */
const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../../docs/specs/food-search', file), 'utf8'));
const FOODS: Record<string, { n: string; b: string }> = read('foods.fixture.json');
const CASES: [typed: string, want: string][] = read('cases.json');

/** Each food goes in as [id, food], the way engine.js takes them. */
const index = buildIndex(Object.entries(read('foods.fixture.json')));
const inGramsOrOunces = (unit: string) => unit === 'g' || unit === 'oz';

/** The first row of each piece as cases.json writes it: "Egg, large | 2 egg ; Bacon, cooked | 3 slice". */
const firstRows = (typed: string) =>
  searchLine(index, typed)
    .map(({ results: [first] }) => {
      const found = first && FOODS[first.id];
      if (!found) return 'none';
      const brand = found.b && found.b !== 'Meal' ? `${found.b} ` : '';
      return `${brand}${found.n} | ${Number(first.amount.toFixed(inGramsOrOunces(first.unit) ? 1 : 3))} ${first.unit}`;
    })
    .join(' ; ');

describe('the 72 typed cases', () => {
  it('[FOOD-040] are all here', () => {
    expect(CASES).toHaveLength(72);
  });

  it.each(CASES)('[FOOD-040] "%s" gives %s', (typed, want) => {
    expect(firstRows(typed)).toBe(want);
  });
});

describe('what else people type', () => {
  it.each(['', '   ', ',', '寿司', '🥚'])('[FOOD-040] "%s" finds nothing', (typed) => {
    expect(searchLine(index, typed).flatMap((piece) => piece.results)).toEqual([]);
  });

  it('[FOOD-040] capitals and spaces around it make no difference', () => {
    expect(firstRows('  2 EGGS ')).toBe('Egg, large | 2 egg');
  });

  it('[FOOD-040] a food with no match keeps its place in the line', () => {
    expect(firstRows('2 eggs, kvass, toast')).toBe('Egg, large | 2 egg ; none ; Bread, whole wheat | 2 slice');
  });

  it('[FOOD-040] a food that cannot be measured in cups shows its usual amount', () => {
    expect(firstRows('2 cups chicken burrito bowl')).toBe('Chicken burrito bowl | 1 bowl');
  });

  it.each(['0 eggs', '99999 eggs'])('[FOOD-040] "%s" shows the usual amount', (typed) => {
    expect(firstRows(typed)).toBe('Egg, large | 2 egg');
  });
});
