import { emptyD1 } from '../data/d1';
import { newPhone } from '../data/server';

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

/** A database where another person, who said yes to backing up food, has a food they typed themselves. */
async function whereSomebodyTyped(name: string, code: string) {
  const db = emptyD1();
  const somebody = await newPhone(db);
  await somebody.answer('food', true, MORNING);
  const person = db.rows('SELECT person_id AS id FROM devices')[0]!.id;
  const typed = { id: 'soup', kind: 'food', item: { ...nutritionOf(IN_LIST), key: 'own:soup', name, barcode: code } };
  // As the backup keeps it. Sending own foods to the backup is the work of another task.
  db.rows(
    `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, received_at)
     VALUES (?, 'own_food:soup', 'own_food', 1, ?, 1, ?, ?)`,
    ...[person, MORNING, JSON.stringify(typed), MORNING],
  );
  return db;
}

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
      const mine = await foodServer({ db: await whereSomebodyTyped('Soup I typed', CODE) });
      if (where === 'Open Food Facts') mine.openFoodFactsHolds(AT_OFF);
      else mine.listHolds(IN_LIST);
      expect(found(await mine.lookUp(CODE)).name).toBe(where === 'Open Food Facts' ? AT_OFF.name : IN_LIST.name);
    },
  );

  // Their yes was for a backup of their own. A yes for showing it to others does not exist (docs/build/BLOCKED.md).
  it('[FOOD-044] what another person typed is not shown to a stranger, by its code or by its name', async () => {
    const code = barcode('09990000006');
    const mine = await foodServer({ db: await whereSomebodyTyped('Kumquat broth', code) });
    mine.listHolds(IN_LIST);
    expect(found(await mine.lookUp(CODE)).name).toBe('Tomato Soup');
    expect(refusal(await mine.lookUp(code))).toBe('404 not_found');
    expect(hits(await mine.search('kumquat broth'))).toEqual([]);
  });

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

  // The filled check is for the maker's, a chain's or USDA's numbers (docs/specs/food.md, Marks). Its row here says
  // confirmed = 1, which only means that its calories and macros agree.
  it('[FOOD-044] has no check mark, also when its calories and macros agree', async () => {
    food.openFoodFactsHolds(AT_OFF);
    expect(found(await food.lookUp(CODE)).mark).not.toBe('confirmed');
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

  it('[FOOD-044] is asked for at Open Food Facts and nowhere else', async () => {
    food.openFoodFactsHolds(AT_OFF);
    found(await food.lookUp(CODE));
    expect(food.outside.filter((r) => !/(^|\.)openfoodfacts\.org$/.test(new URL(r.url).hostname))).toEqual([]);
  });
});

it('[FOOD-044] a food from the packaged list is not copied into the database of Open Food Facts', async () => {
  food.listHolds(IN_LIST);
  found(await food.lookUp(CODE));
  expect(food.offDb.tablesHolding('Tomato Soup')).toEqual([]);
  expect(food.offDb.tablesHolding(CODE)).toEqual([]);
});

it('[FOOD-044] nobody outside is told of a search, or of a code in the packaged list', async () => {
  food.listHolds(IN_LIST);
  expect(hits(await food.search('tomato soup'))).toHaveLength(1);
  expect(hits(await food.search('quuxberry'))).toEqual([]);
  found(await food.lookUp(CODE));
  expect(food.outside).toEqual([]);
});
