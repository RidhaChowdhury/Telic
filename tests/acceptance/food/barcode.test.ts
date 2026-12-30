import {
  barcode,
  foodServer,
  found,
  nutritionOf,
  openFoodFactsShape,
  refusal,
  type FoodServer,
  type Packaged,
  type Product,
} from './food-server';

/** FOOD-015, on the server: a barcode goes in, a food in the shape of the contract comes out. All foods are made up. */
const GRANOLA: Packaged = {
  id: 'fdc:900001',
  barcode: barcode('09990000001'),
  name: 'Maple Granola',
  brand: 'Harbor Mill',
  serving: '1 cup (55 g)',
  grams: 55,
  kcal: 250,
  protein: 6,
  carbs: 38,
  fat: 8.5,
};
const BISCUITS: Product = {
  barcode: barcode('871999000001'),
  name: 'Spiced biscuits',
  brand: 'Tuinhof',
  serving: '2 biscuits (25 g)',
  grams: 25,
  kcal: 120,
  protein: 1.5,
  carbs: 18,
  fat: 4.5,
};
const NOBODY_KNOWS = barcode('09990009999');

let food: FoodServer;
beforeEach(async () => {
  food = await foodServer();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('a barcode in the packaged list', () => {
  it('[FOOD-015] comes back with name, brand, serving, calories and macros', async () => {
    food.listHolds(GRANOLA);
    const item = found(await food.lookUp(GRANOLA.barcode!));
    expect(item).toMatchObject({
      ...nutritionOf(GRANOLA),
      key: 'fdc:900001',
      barcode: GRANOLA.barcode,
      gramsPerServing: 55,
      kind: 'brand',
      source: 'usda',
      mark: 'confirmed',
    });
  });

  it('[FOOD-015] with numbers from the maker says so, and not that they are from USDA', async () => {
    food.listHolds({ ...GRANOLA, source: 'maker' });
    expect(found(await food.lookUp(GRANOLA.barcode!)).source).toBe('maker');
  });

  it.each(['protein', 'carbs', 'fat'] as const)('[FOOD-015] with no %s on record says unknown, not 0', async (missing) => {
    const partly = { ...GRANOLA, [missing]: null };
    food.listHolds(partly);
    expect(found(await food.lookUp(GRANOLA.barcode!)).perServing).toEqual(nutritionOf(partly).perServing);
  });

  it('[FOOD-015] with 0 calories and 0 g of everything says 0, not unknown', async () => {
    const cola = { ...GRANOLA, name: 'Zero Cola', kcal: 0, protein: 0, carbs: 0, fat: 0 };
    food.listHolds(cola);
    expect(found(await food.lookUp(cola.barcode!)).perServing).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });

  it('[FOOD-015] with no brand and no weight says so', async () => {
    food.listHolds({ ...GRANOLA, brand: null, serving: '1 cup', grams: null });
    const item = found(await food.lookUp(GRANOLA.barcode!));
    expect(item.brand).toBeNull();
    expect(item.gramsPerServing ?? null).toBeNull();
  });

  it('[FOOD-015] whose calories and macros do not agree has no check mark', async () => {
    food.listHolds({ ...GRANOLA, kcal: 900, confirmed: false });
    const item = found(await food.lookUp(GRANOLA.barcode!));
    expect(item.perServing.kcal).toBe(900);
    expect(item.mark).not.toBe('confirmed');
  });

  // An iPhone reads the 12 digits under a US barcode as 13, with a 0 in front. The list here holds 12.
  it.each([
    ['as printed, 12 digits', ''],
    ['as an iPhone reads it, 13 digits', '0'],
    ['as a case code, 14 digits', '00'],
  ])('[FOOD-015] is found %s', async (_, zeros) => {
    food.listHolds(GRANOLA);
    expect(found(await food.lookUp(`${zeros}${GRANOLA.barcode}`)).name).toBe('Maple Granola');
  });
});

describe('a barcode only Open Food Facts knows', () => {
  it('[FOOD-015] comes back with name, brand, serving, calories and macros', async () => {
    food.openFoodFactsHolds(BISCUITS);
    const item = found(await food.lookUp(BISCUITS.barcode!));
    expect(item).toMatchObject({ ...nutritionOf(BISCUITS), barcode: BISCUITS.barcode, gramsPerServing: 25 });
  });

  it.each(['protein', 'carbs', 'fat'] as const)('[FOOD-015] with no %s on record says unknown, not 0', async (missing) => {
    const partly = { ...BISCUITS, [missing]: null };
    food.openFoodFactsHolds(partly);
    expect(found(await food.lookUp(BISCUITS.barcode!)).perServing).toEqual(nutritionOf(partly).perServing);
  });

  it.each([
    ['12 digits', ''],
    ['13 digits', '0'],
  ])('[FOOD-015] is found by a US code of %s', async (_, zeros) => {
    const us = barcode('09990000002');
    food.openFoodFactsHolds({ ...BISCUITS, barcode: us });
    expect(found(await food.lookUp(`${zeros}${us}`)).name).toBe('Spiced biscuits');
  });
});

/**
 * If the server asks Open Food Facts itself, it has to read the answer as they write it. If it only reads its own copy,
 * it asks nobody and does not know the food.
 */
describe('a barcode that is on the site of Open Food Facts and not in our copy', () => {
  const { nutriments, ...rest } = openFoodFactsShape(BISCUITS);
  const only100g = Object.fromEntries(Object.entries(nutriments).filter(([k]) => !k.endsWith('_serving')));
  const readOrUnknown = async (shape: object) => {
    food.listHolds(GRANOLA);
    found(await food.lookUp(GRANOLA.barcode!));
    food.onlyTheirSiteHolds(BISCUITS.barcode!, shape);
    const answer = await food.lookUp(BISCUITS.barcode!);
    return food.outside.length > 0 ? found(answer).perServing : refusal(answer);
  };
  const expected = (perServing: object) => (food.outside.length > 0 ? perServing : '404 not_found');

  it('[FOOD-015] is read for one serving, not for 100 g', async () => {
    const got = await readOrUnknown({ ...rest, nutriments });
    expect(got).toEqual(expected(nutritionOf(BISCUITS).perServing));
  });

  it('[FOOD-015] is worked out for one serving when the site only has 100 g', async () => {
    const got = await readOrUnknown({ ...rest, nutriments: only100g });
    expect(got).toEqual(expected(nutritionOf(BISCUITS).perServing));
  });

  it('[FOOD-015] keeps a macro the site leaves out unknown', async () => {
    const got = await readOrUnknown(openFoodFactsShape({ ...BISCUITS, fat: null }));
    expect(got).toEqual(expected({ kcal: 120, proteinG: 1.5, carbsG: 18, fatG: null }));
  });

  it('[FOOD-015] is not a food when the site has no calories for it', async () => {
    food.listHolds(GRANOLA);
    found(await food.lookUp(GRANOLA.barcode!));
    food.onlyTheirSiteHolds(BISCUITS.barcode!, { ...rest, nutriments: { proteins_100g: 6 } });
    expect(refusal(await food.lookUp(BISCUITS.barcode!))).toBe('404 not_found');
  });
});

describe('a lookup that cannot give a food', () => {
  beforeEach(async () => {
    food.listHolds(GRANOLA);
    found(await food.lookUp(GRANOLA.barcode!));
  });

  it.each([404, 200] as const)(
    '[FOOD-015] is not_found when no source knows the code, and Open Food Facts says so with %s',
    async (status) => {
      food.theirSiteSaysUnknownWith(status);
      expect(refusal(await food.lookUp(NOBODY_KNOWS))).toBe('404 not_found');
    },
  );

  it.each(['12345', '123456789012345', '09990000001x', '%27%20OR%201%3D1'])(
    '[FOOD-015] is a bad request for the code %s',
    async (code) => {
      expect(refusal(await food.lookUp(code))).toBe('400 bad_request');
    },
  );

  it('[FOOD-015] is refused without a token', async () => {
    expect(refusal(await food.get(`/v1/foods/barcode/${GRANOLA.barcode}`, null))).toBe('401 unauthorized');
  });
});
