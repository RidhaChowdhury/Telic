import { emptyD1 } from '../data/d1';
import { newSignedInPhone } from '../data/server';

import {
  barcode,
  foodServer,
  found,
  hits,
  nutritionOf,
  refusal,
  type FoodServer,
  type Packaged,
  type Product,
} from './food-server';

/**
 * FOOD-044, the server's part: the packaged list, then Open Food Facts, and the two never mixed. A person's own foods come
 * first and are on the phone. The link is drawn by the food panel, from `source` and the code in `key`.
 */
const CODE = barcode('871999000002');
const IN_LIST: Packaged = {
  id: 'fdc:900002',
  barcode: CODE,
  name: 'Tomato Soup',
  brand: 'Harbor Mill',
  serving: '1 can (300 g)',
  grams: 300,
  kcal: 180,
  protein: 4,
  carbs: 32,
  fat: 4,
};
const AT_OFF: Product = { ...IN_LIST, name: 'Pomodoro zuppa', brand: 'Orto Lungo', kcal: 210, protein: 5 };
const MORNING = '2026-12-30T07:00:00.000Z';

let food: FoodServer;
beforeEach(async () => {
  food = await foodServer();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('where a barcode is looked up', () => {
  it('[FOOD-044] the packaged list wins when Open Food Facts knows the code too', async () => {
    food.listHolds(IN_LIST);
    food.openFoodFactsHolds(AT_OFF);
    expect(found(await food.lookUp(CODE))).toMatchObject({ ...nutritionOf(IN_LIST), source: 'usda' });
  });

  it('[FOOD-044] Open Food Facts is not asked about a code in the packaged list', async () => {
    food.listHolds(IN_LIST);
    food.openFoodFactsHolds(AT_OFF);
    found(await food.lookUp(CODE));
    expect(food.openFoodFacts.asked).toBe(false);
  });

  it('[FOOD-044] Open Food Facts answers for a code the packaged list does not have', async () => {
    food.listHolds({ ...IN_LIST, barcode: barcode('09990000003') });
    food.openFoodFactsHolds(AT_OFF);
    expect(found(await food.lookUp(CODE))).toMatchObject(nutritionOf(AT_OFF));
  });

  it.each(['the packaged list', 'Open Food Facts'])(
    '[FOOD-044] %s wins over what another person typed for the code',
    async (where) => {
      const db = emptyD1();
      const somebody = await newSignedInPhone(db);
      const mine = await foodServer({ db });
      await somebody.answer('food', true, MORNING);
      const typed = {
        id: 'soup',
        kind: 'food',
        item: { ...nutritionOf(IN_LIST), key: 'own:soup', name: 'Soup I typed', barcode: CODE },
      };
      const change = { id: 'own_food:soup', deleted: false, editedAt: MORNING, baseVersion: 0, body: typed };
      const sent = await somebody.send('POST', '/v1/entries', { changes: [change] });
      expect(sent.body).toMatchObject({ accepted: ['own_food:soup'] });
      if (where === 'Open Food Facts') mine.openFoodFactsHolds(AT_OFF);
      else mine.listHolds(IN_LIST);
      expect(found(await mine.lookUp(CODE)).name).toBe(where === 'Open Food Facts' ? AT_OFF.name : IN_LIST.name);
    },
  );

  it('[FOOD-044] without a database for Open Food Facts the packaged list still works, and the rest is not found', async () => {
    const alone = await foodServer({ withOpenFoodFacts: false });
    alone.listHolds(IN_LIST);
    expect(found(await alone.lookUp(CODE)).name).toBe('Tomato Soup');
    expect(refusal(await alone.lookUp(barcode('09990000004')))).toBe('404 not_found');
  });
});

describe('a food from Open Food Facts', () => {
  it('[FOOD-044] says where it is from, with the code its link needs', async () => {
    food.openFoodFactsHolds(AT_OFF);
    expect(found(await food.lookUp(CODE))).toMatchObject({ source: 'off', key: `off:${CODE}`, barcode: CODE });
  });

  it('[FOOD-044] is kept nowhere in the main database, also when it is looked up twice', async () => {
    food.openFoodFactsHolds(AT_OFF);
    found(await food.lookUp(CODE));
    expect(found(await food.lookUp(CODE)).source).toBe('off');
    expect(food.db.tablesHolding('Pomodoro zuppa')).toEqual([]);
    expect(food.db.tablesHolding(CODE)).toEqual([]);
  });

  it('[FOOD-044] does not show when its name is typed, because it is for barcodes only', async () => {
    food.listHolds(IN_LIST);
    food.openFoodFactsHolds(AT_OFF);
    expect(hits(await food.search('tomato soup')).map((i) => i.name)).toEqual(['Tomato Soup']);
    expect(hits(await food.search('pomodoro zuppa'))).toEqual([]);
    expect(food.openFoodFacts.asked).toBe(false);
  });

  it('[FOOD-044] is asked for without saying who asks', async () => {
    food.openFoodFactsHolds(AT_OFF);
    found(await food.lookUp(CODE));
    const [device] = food.db.rows('SELECT id, person_id FROM devices');
    const said = food.outside.map((r) => r.sent).join('\n');
    for (const secret of [food.token, String(device?.id), String(device?.person_id)]) expect(said).not.toContain(secret);
  });
});

it('[FOOD-044] a food from the packaged list is not copied into the database of Open Food Facts', async () => {
  food.listHolds(IN_LIST);
  found(await food.lookUp(CODE));
  expect(food.offDb.tablesHolding('Tomato Soup')).toEqual([]);
  expect(food.offDb.tablesHolding(CODE)).toEqual([]);
});
