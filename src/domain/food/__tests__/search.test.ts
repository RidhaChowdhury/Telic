import { readFileSync } from 'fs';
import { join } from 'path';

import { buildIndex, caloriesOnly, searchLine, type SearchFood } from '..';

/** The reference this is a port of, with its foods and its 72 typed lines. */
const HOME = join(__dirname, '../../../../docs/specs/food-search');
const read = (file: string) => JSON.parse(readFileSync(join(HOME, file), 'utf8'));
const engine = jest.requireActual(join(HOME, 'engine.js'));
const CASES: [typed: string, want: string][] = read('cases.json');
const FOODS: [string, SearchFood][] = Object.entries(read('foods.fixture.json'));
const index = buildIndex(FOODS);

interface EngineRow {
  id: string;
  S: number;
}
/** Every row of every piece, as the reference orders them. */
function reference(line: string) {
  const pieces: string[] = engine.cut(line, engine.oneFood(FOODS));
  let restaurant = '';
  return pieces.map((piece) => {
    const { list, own, A } = engine.look(FOODS, piece, restaurant, pieces.length > 1);
    const foodOf = (id: string) => FOODS.find(([other]) => other === id)?.[1];
    const first = list[0] && foodOf(list[0].id);
    if (first?.net && first.b) restaurant = first.b;
    return list.map(({ id, S }: EngineRow, i: number) => {
      const food = foodOf(id);
      return { id, score: S, yours: i < own, quantity: engine.take(food, A)?.q ?? food?.q };
    });
  });
}
const ours = (line: string) =>
  searchLine(index, line).map(({ results }) =>
    results.map(({ id, score, yours, quantity }) => ({ id, score: expect.closeTo(score, 9), yours, quantity })),
  );
const firstRow = (line: string) => {
  const row = searchLine(index, line)[0]?.results[0];
  return row && `${row.food.n} | ${Number(row.amount.toFixed(3))} ${row.unit}`;
};

describe('the port gives what the reference gives, in every row', () => {
  it.each(CASES)('"%s"', (typed) => {
    expect(reference(typed)).toEqual(ours(typed));
  });

  it.each([
    'steak',
    'a',
    'the',
    'milk 2 cups',
    '2 tbsp milk',
    '1 kg rice',
    'two dozen eggs',
    'half a dozen eggs',
    'half a cup of oats',
    'a couple of eggs',
    '7 up',
    'pb & j',
    'pbandj sandwich',
    'rice bowl shake',
    'juniper salmon, fries, steak frites',
    'chicken, chicken, chicken',
    '1 glass orange juice',
    '3 pieces banana',
    '5 lb rice',
    '2 bowls greek yogurt',
    '12 almonds',
    'greek granola',
    'salmon lentil soup',
    'CRÈME brûlée and jalapeño',
    'choc milk + oj; bbq chicken\nveg',
  ])('"%s", which is not among the 72', (typed) => {
    expect(reference(typed)).toEqual(ours(typed));
  });

  it('whatever part of a food is typed', () => {
    for (const [, { n, b }] of FOODS) {
      const name = `${b ?? ''} ${n}`.trim();
      for (const typed of [name, name.slice(0, 3), name.slice(0, 6), name.slice(1, 9), `2 ${n}`, `100 g ${n}`]) {
        expect({ typed, rows: reference(typed) }).toEqual({ typed, rows: ours(typed) });
      }
    }
  });
});

describe('a comma', () => {
  it.each([
    ['1,5 cups rice', 'White rice, cooked | 1.5 cup'],
    ['0,5 avocado', 'Avocado | 0.5 avocado'],
    ['1,000 g salmon', 'Salmon, baked | 1000 g'],
  ])('inside a number is part of it: "%s"', (typed, want) => {
    expect(searchLine(index, typed)).toHaveLength(1);
    expect(firstRow(typed)).toBe(want);
  });

  it('after a food starts the next one, also with no space', () => {
    expect(searchLine(index, '2 eggs,3 toast').map((piece) => piece.text)).toEqual(['2 eggs', '3 toast']);
    expect(searchLine(index, 'eggs 2, 3 toast').map((piece) => piece.text)).toEqual(['eggs 2', '3 toast']);
  });
});

describe('odd things to type', () => {
  it.each(['constructor', 'toString of rice', '__proto__', '1/0 rice', '%', 'x', '.5'])('"%s" is only text', (typed) => {
    for (const { results } of searchLine(index, typed)) {
      results.forEach((row) => expect(Number.isFinite(row.amount) && row.amount > 0).toBe(true));
    }
  });

  it('a very long line does not hang', () => {
    const started = performance.now();
    searchLine(index, 'chicken 2 '.repeat(200));
    searchLine(index, 'a'.repeat(5000));
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('an empty list finds nothing', () => {
    expect(searchLine(buildIndex([]), 'egg')).toEqual([{ text: 'egg', results: [] }]);
  });
});

describe('a line with only calories', () => {
  it.each([
    ['450', 450, null],
    ['450 kcal', 450, null],
    ['300 cal 25p', 300, 25],
    ['1,200 Calories 90 g protein', 1200, 90],
  ])('"%s"', (typed, kcal, proteinG) => {
    expect(caloriesOnly(typed)).toEqual({ kcal, proteinG });
  });

  it.each(['', '5', '0 kcal', '200g chicken', '450 kcal bar', '12345 kcal'])('"%s" is not one', (typed) => {
    expect(caloriesOnly(typed)).toBeNull();
  });
});
