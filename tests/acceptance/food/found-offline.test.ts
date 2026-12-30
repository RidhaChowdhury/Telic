import { FoodEntry } from '@/contracts/entities/food';

import {
  brand,
  food,
  foodPhone,
  logged,
  OFFLINE_LINE,
  PLAIN,
  putAway,
  typedByHand,
  type FoodPhone,
  type Own,
} from './food-phone';

/**
 * FOOD-011, the part under the screen: what a phone with no signal finds, and the line it shows. The screen itself, with
 * the plain foods that really ship, is .maestro/accept/food-offline.yml. The brands were looked up and logged before.
 */
const YOGURT = brand('9001', 'Greek yogurt, plain 2%', { kcal: 170, servingLabel: '1 cup', barcode: '099900000050' });
const SALAD = typedByHand('salad', 'Greek salad');
const YOGURT_AND_OATS: Own = {
  id: 'bowl',
  kind: 'meal',
  item: food('own:bowl', 'Greek yogurt and oats', { mark: 'yours', servingLabel: '1 meal' }),
  parts: [{ item: YOGURT, quantity: 1 }],
};
const PLAIN_GRE = ['Greek yogurt, nonfat, plain', 'Green beans, cooked', 'Green peas, cooked', 'Green tea, unsweetened'];

let phone: FoodPhone;
beforeEach(() => {
  phone = foodPhone();
  phone.source.offline = true;
});
afterEach(putAway);

describe('with no signal', () => {
  it('[FOOD-011] the plain foods on the phone are found, also by somebody who never logged anything', async () => {
    const search = phone.openSearch();
    await search.type('egg');
    expect(search.names()).toEqual(['Egg, large']);
  });

  it('[FOOD-011] own foods are found and come first: logged before, saved as a meal, or typed by hand and never logged', async () => {
    phone.mine.own = [SALAD, YOGURT_AND_OATS];
    phone.mine.entries = [logged(YOGURT, '2026-12-29T08:10:00.000Z')];
    const search = phone.openSearch();
    await search.type('gre');
    expect(search.names().slice(0, 3).sort()).toEqual(['Greek salad', 'Greek yogurt and oats', 'Greek yogurt, plain 2%']);
    expect(search.names().slice(3).sort()).toEqual(PLAIN_GRE);
  });

  it('[FOOD-011] a food typed by hand while the search is open is found by the next letter', async () => {
    const search = phone.openSearch();
    await search.type('sal');
    phone.mine.own = [SALAD];
    await search.type('sala');
    expect(search.names()).toEqual(['Greek salad']);
  });

  it('[FOOD-011] a food logged once two years ago, 5,000 entries back, is still found', async () => {
    const since = Array.from({ length: 5_000 }, (_, i) =>
      logged(PLAIN[i % PLAIN.length]!, new Date(Date.UTC(2024, 11, 31) + i * 12_600_000).toISOString()),
    );
    phone.mine.entries = [logged(brand('9002', 'Kumquat jam'), '2024-12-30T08:00:00.000Z'), ...since];
    const search = phone.openSearch();
    await search.type('kumquat');
    expect(search.names()).toEqual(['Kumquat jam']);
  });

  it('[FOOD-011] a food logged many times is one row', async () => {
    phone.mine.entries = ['27', '28', '29'].map((day) => logged(YOGURT, `2026-12-${day}T08:10:00.000Z`));
    const search = phone.openSearch();
    await search.type('gre');
    expect(search.names().filter((name) => name === YOGURT.name)).toHaveLength(1);
  });

  it('[FOOD-011] what is found can be logged: an own food in the amount it had last time, a plain one in its usual amount', async () => {
    phone.mine.entries = [logged(YOGURT, '2026-12-29T08:10:00.000Z', 1.5)];
    const search = phone.openSearch();
    await search.type('greek yogurt');
    const own = search.shown().rows[0]!;
    await search.type('egg');
    const egg = search.shown().rows[0]!;
    expect([own, egg].map((row) => [row.item.name, row.quantity])).toEqual([
      ['Greek yogurt, plain 2%', 1.5],
      ['Egg, large', 2],
    ]);
    for (const { item, quantity } of [own, egg])
      expect(FoodEntry.safeParse({ ...logged(item, '2026-12-30T18:00:00.000Z'), quantity }).success).toBe(true);
  });
});

describe('the line about the connection', () => {
  it('[FOOD-011] says that the phone is offline', async () => {
    const search = phone.openSearch();
    await search.typeAndWait('gre');
    expect(search.shown().line).toBe(OFFLINE_LINE);
    expect(search.names().sort()).toEqual(PLAIN_GRE);
  });

  it('[FOOD-011] shows too when the phone finds nothing, so nobody thinks the food does not exist', async () => {
    const search = phone.openSearch();
    await search.typeAndWait('kvass');
    expect(search.shown()).toMatchObject({ rows: [], line: OFFLINE_LINE });
  });

  it('[FOOD-011] is not there with signal', async () => {
    phone.source.offline = false;
    const search = phone.openSearch();
    await search.typeAndWait('gre');
    expect(search.shown().line).toBeNull();
  });

  it('[FOOD-011] comes when the signal is lost in the middle, and goes when it is back', async () => {
    phone.source.offline = false;
    phone.source.finds.set('green', [brand('9003', 'Green pea soup')]);
    const search = phone.openSearch();
    await search.typeAndWait('gr');
    phone.source.offline = true;
    await search.typeAndWait('gre');
    expect(search.shown().line).toBe(OFFLINE_LINE);
    phone.source.offline = false;
    await search.typeAndWait('green');
    expect(search.shown().line).toBeNull();
    expect(search.names()).toContain('Green pea soup');
  });
});
