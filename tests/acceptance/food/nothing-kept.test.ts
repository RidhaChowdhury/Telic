import { inspect } from 'node:util';

import { barcode, foodServer, found, hits, refusal, type FoodServer, type Packaged } from './food-server';

/**
 * What somebody eats is health data. The contract says of both calls "Only reads", and of the words "not stored with the
 * phone". GUARDRAILS, section 6: nothing personal in logs. ARCHITECTURE.md: logs
 * hold route, status, time and a request id, so not who asked, nor which food was found. A source that fails is where a
 * log gives most away.
 */
const PUFFS: Packaged = {
  id: 'fdc:900007',
  barcode: barcode('09990000007'),
  name: 'Zanzibar Puffs',
  brand: 'Harbor Mill',
  serving: '1 cup (30 g)',
  grams: 30,
  kcal: 120,
  protein: 2,
  carbs: 25,
  fat: 1,
};
/** Small letters, so it is not the name in the list. */
const TYPED = 'zanzib';
const NOBODY_HAS = 'quuxberry';
const AT_OFF = { ...PUFFS, barcode: barcode('871999000007'), name: 'Pomodoro zuppa' };
const NOBODY_KNOWS = barcode('09990009999');

let food: FoodServer;
beforeEach(async () => {
  food = await foodServer();
  food.listHolds(PUFFS);
  food.openFoodFactsHolds(AT_OFF);
});
afterEach(() => {
  jest.restoreAllMocks();
});

const says = async (typed: string) => hits(await food.search(typed)).map((i) => i.name);
const finds = async (code: string) => found(await food.lookUp(code)).name;
/** Everything that says which phone, or whose, asked. */
const who = () => {
  const [device] = food.db.rows('SELECT id, person_id, token_hash FROM devices');
  return { device: String(device!.id), person: String(device!.person_id), token: food.token, hash: String(device!.token_hash) };
};

describe('in the databases', () => {
  it.each([
    ['words that find a food', TYPED, () => says(TYPED), ['Zanzibar Puffs']],
    ['words that find nothing', NOBODY_HAS, () => says(NOBODY_HAS), []],
  ])('[FOOD-023] %s are not kept', async (_, words, search, shown) => {
    expect(await search()).toEqual(shown);
    expect(food.db.tablesHolding(words)).toEqual([]);
    expect(food.offDb.tablesHolding(words)).toEqual([]);
  });

  it('[FOOD-015] a code that finds a food is not kept beside the list', async () => {
    const before = food.db.tablesHolding(PUFFS.barcode!);
    expect(await finds(PUFFS.barcode!)).toBe('Zanzibar Puffs');
    expect(food.db.tablesHolding(PUFFS.barcode!)).toEqual(before);
  });

  // By name or by key: a list of keys beside a phone says what somebody eats just as well.
  it.each([
    ['FOOD-023', 'a search', () => says(TYPED), ['Zanzibar Puffs']],
    ['FOOD-015', 'a lookup', () => finds(PUFFS.barcode!), 'Zanzibar Puffs'],
  ])('[%s] the food that %s found is not kept beside the list', async (_, __, asks, shown) => {
    const holding = () => [PUFFS.name, '900007'].map((text) => food.db.tablesHolding(text));
    const before = holding();
    expect(await asks()).toEqual(shown);
    expect(holding()).toEqual(before);
  });

  // That database is given to the public every month (docs/specs/food.md, Open Food Facts duties).
  it('[FOOD-044] the one of Open Food Facts never says who asked', async () => {
    expect(await finds(AT_OFF.barcode)).toBe('Pomodoro zuppa');
    expect(await finds(PUFFS.barcode!)).toBe('Zanzibar Puffs');
    expect(refusal(await food.lookUp(NOBODY_KNOWS))).toBe('404 not_found');
    expect(await says(TYPED)).toEqual(['Zanzibar Puffs']);
    for (const secret of Object.values(who())) expect(food.offDb.tablesHolding(secret)).toEqual([]);
  });

  it('[FOOD-015] a code nobody knows is not kept in the main database', async () => {
    expect(await finds(PUFFS.barcode!)).toBe('Zanzibar Puffs');
    expect(refusal(await food.lookUp(NOBODY_KNOWS))).toBe('404 not_found');
    expect(food.db.tablesHolding(NOBODY_KNOWS)).toEqual([]);
  });
});

describe('in the log of the server', () => {
  let log: string[];
  beforeEach(() => {
    log = [];
    for (const level of ['debug', 'log', 'info', 'warn', 'error', 'trace'] as const)
      jest.spyOn(console, level).mockImplementation((...said: unknown[]) => {
        log.push(...said.map((s) => (typeof s === 'string' ? s : inspect(s, { depth: 8 }))));
      });
  });
  const logged = () => log.join('\n').toLowerCase();
  /** Which of these the log holds: who asked, and the foods they may have found. */
  const givenAway = () =>
    Object.entries({ ...who(), food: PUFFS.name, key: PUFFS.id, foodAtOff: AT_OFF.name })
      .filter(([, text]) => logged().includes(text.toLowerCase()))
      .map(([what]) => what);

  it.each([
    ['that find a food', TYPED, () => says(TYPED), ['Zanzibar Puffs']],
    ['that find nothing', NOBODY_HAS, () => says(NOBODY_HAS), []],
  ])('[FOOD-023] there are no words %s, nor who asked or what was found', async (_, words, search, shown) => {
    expect(await search()).toEqual(shown);
    expect(logged()).not.toContain(words);
    expect(givenAway()).toEqual([]);
  });

  it.each([
    ['in the packaged list', PUFFS.barcode!, 'Zanzibar Puffs'],
    ['only Open Food Facts knows', AT_OFF.barcode, 'Pomodoro zuppa'],
  ])('[FOOD-015] there is no code %s, nor who asked or what was found', async (_, code, name) => {
    expect(await finds(code)).toBe(name);
    expect(logged()).not.toContain(code);
    expect(givenAway()).toEqual([]);
  });

  it('[FOOD-015] there is no code that nobody knows, nor who asked', async () => {
    expect(await finds(PUFFS.barcode!)).toBe('Zanzibar Puffs');
    expect(refusal(await food.lookUp(NOBODY_KNOWS))).toBe('404 not_found');
    expect(logged()).not.toContain(NOBODY_KNOWS);
    expect(givenAway()).toEqual([]);
  });

  it('[FOOD-017] there are no words, nor who asked, when the packaged list is down', async () => {
    food.packagedList.isDown();
    expect(refusal(await food.search(TYPED))).toBe('502 upstream');
    expect(logged()).not.toContain(TYPED);
    expect(givenAway()).toEqual([]);
  });

  it('[FOOD-017] there is no code, nor who asked, when Open Food Facts is down', async () => {
    food.openFoodFacts.isDown();
    expect(refusal(await food.lookUp(AT_OFF.barcode))).toBe('502 upstream');
    expect(logged()).not.toContain(AT_OFF.barcode);
    expect(givenAway()).toEqual([]);
  });
});
