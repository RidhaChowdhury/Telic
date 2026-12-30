import { EVERYDAY, OTHERS } from './everyday-foods';
import { foodServer, found, hits, refusal, type FoodServer, type Packaged } from './food-server';

/** FOOD-023: of 50 everyday foods in a list of 450, at least 40 are found, by their words or their barcode. */
let food: FoodServer;
beforeEach(async () => {
  food = await foodServer();
  // The others come first, so the order of the list does not help.
  food.listHolds(...OTHERS, ...EVERYDAY.map((e) => e.food));
});
afterEach(() => {
  jest.restoreAllMocks();
});

const names = async (typed: string, limit?: number) => hits(await food.search(typed, limit)).map((i) => i.name);

it('[FOOD-023] at least 40 of the 50 are found with their calories and protein, among the first five', async () => {
  const finds = async (typed: string | undefined, meant: Packaged) => {
    // A code that is not in the list is a miss. Anything else that is not a food stops the test in hits() or found().
    const scan = typed === undefined ? await food.lookUp(meant.barcode!) : null;
    const shown = typed !== undefined ? hits(await food.search(typed, 5)) : scan!.status === 404 ? [] : [found(scan!)];
    expect(shown.length).toBeLessThanOrEqual(5);
    return shown.some(
      (i) =>
        i.name === meant.name &&
        i.brand === meant.brand &&
        i.perServing.kcal === meant.kcal &&
        i.perServing.proteinG === meant.protein,
    );
  };
  expect(new Set(EVERYDAY.map((e) => e.food.name)).size).toBe(50);
  const missed: string[] = [];
  for (const { typed, food: meant } of EVERYDAY) if (!(await finds(typed, meant))) missed.push(typed ?? `scan of ${meant.name}`);
  // Names every miss when there are more than 10.
  expect(missed.length > 10 ? missed : []).toEqual([]);
});

describe('a search', () => {
  it('[FOOD-023] finds a food while its name is still being typed', async () => {
    expect(await names('cheeri', 5)).toContain('Cheerios');
  });

  it('[FOOD-023] keeps calories and an unknown protein apart: unknown is not 0', async () => {
    const { food: cereal } = EVERYDAY[0]!;
    food.listHolds({ ...cereal, id: 'fdc:940000', name: 'Zanzibar Puffs', protein: null });
    expect(hits(await food.search('zanzibar')).map((i) => i.perServing)).toEqual([
      { kcal: cereal.kcal, proteinG: null, carbsG: null, fatG: null },
    ]);
  });

  it('[FOOD-023] with a word no food has finds nothing, and that is not an error', async () => {
    expect(await names('cheerios')).toContain('Cheerios');
    expect(await names('kvass')).toEqual([]);
  });

  it('[FOOD-023] gives no more foods than were asked for, and at most 50', async () => {
    expect(await names('homestyle', 3)).toHaveLength(3);
    expect(await names('homestyle', 50)).toHaveLength(50);
    expect((await names('homestyle')).length).toBeGreaterThan(0);
  });

  it.each([
    '"diet coke',
    'chili*',
    "m&m's",
    'soup AND',
    'NOT soup',
    'pizza (frozen',
    '2% milk',
    "'; DROP TABLE foods; --",
    '🍕🍕',
    'crème',
  ])('[FOOD-023] with %s in the field is answered, not an error', async (typed) => {
    expect(Array.isArray(await names(typed))).toBe(true);
    expect(await names('cheerios')).toContain('Cheerios');
  });

  it.each([
    ['one letter', 'q=c'],
    ['nothing', 'q='],
    ['no words at all', 'limit=5'],
    ['81 letters', `q=${'c'.repeat(81)}`],
    ['51 foods asked for', 'q=cheerios&limit=51'],
    ['0 foods asked for', 'q=cheerios&limit=0'],
  ])('[FOOD-023] with %s is a bad request', async (_, query) => {
    expect(refusal(await food.get(`/v1/foods/search?${query}`))).toBe('400 bad_request');
  });

  it('[FOOD-023] works for a phone that never signed in and is refused without a token', async () => {
    expect(await names('cheerios')).toContain('Cheerios');
    expect(refusal(await food.get('/v1/foods/search?q=cheerios', null))).toBe('401 unauthorized');
  });
});
