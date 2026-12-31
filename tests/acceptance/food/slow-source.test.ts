import type { Answer } from '../data/server';

import { barcode, foodServer, found, hits, refusal, type FoodServer, type Packaged, type Product } from './food-server';

/**
 * FOOD-017, the server's part: a source that is silent for 8 seconds is given up on, and the phone is told `upstream`: the
 * brands could not be reached. Not "no such food", which would offer to type the label. What the phone keeps on screen and
 * the line it shows are the phone's part.
 */
const SOUP: Packaged = {
  id: 'fdc:900005',
  barcode: barcode('09990000005'),
  name: 'Tomato Soup',
  brand: 'Harbor Mill',
  serving: '1 can (300 g)',
  grams: 300,
  kcal: 180,
  protein: 4,
  carbs: 32,
  fat: 4,
};
const BISCUITS: Product = { ...SOUP, barcode: barcode('871999000006'), name: 'Spiced biscuits', brand: 'Tuinhof' };
/** The server stops waiting at 8 seconds. The phone gives up at 10, so the answer has to be on its way before that. */
const ANSWERED_BY = 9_000;

let food: FoodServer;
beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date('2026-12-30T18:00:00.000Z'),
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  // Node's own AbortSignal.timeout does not follow the clock of the test.
  jest.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new DOMException('Timed out', 'TimeoutError')), ms);
    return stop.signal;
  });
  food = await foodServer();
  food.listHolds(SOUP);
  food.openFoodFactsHolds(BISCUITS);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

/** The answer, and how many seconds of the test's clock went by from the moment a source was asked. Stops at 20. */
async function timed(question: Promise<Answer>) {
  let answer: Answer | null = null;
  let failed: unknown = null;
  question.then(
    (a) => (answer = a),
    (e: unknown) => (failed = e),
  );
  const over = () => answer !== null || failed !== null;
  // Reading the token takes real time, not the test's. The clock starts when a source is asked.
  const patience = performance.now() + 3_000;
  while (!over() && !food.packagedList.asked && !food.openFoodFacts.asked && performance.now() < patience) await breathe();
  let ms = 0;
  for (;;) {
    for (let i = 0; i < 10; i += 1) await breathe();
    if (over() || ms >= 20_000) break;
    await jest.advanceTimersByTimeAsync(100);
    ms += 100;
  }
  if (failed) throw failed;
  if (!answer) throw new Error('No answer after 20 seconds');
  return { answer: answer as Answer, ms };
}

describe('a source that never answers', () => {
  it('[FOOD-017] a search says within 9 seconds that the source could not be reached', async () => {
    food.packagedList.neverAnswers();
    const { answer, ms } = await timed(food.search('tomato soup'));
    expect(refusal(answer)).toBe('502 upstream');
    expect(ms).toBeLessThanOrEqual(ANSWERED_BY);
  });

  it('[FOOD-017] a lookup says so when Open Food Facts is silent, and not that nobody knows the code', async () => {
    food.openFoodFacts.neverAnswers();
    const { answer, ms } = await timed(food.lookUp(BISCUITS.barcode!));
    expect(refusal(answer)).toBe('502 upstream');
    expect(ms).toBeLessThanOrEqual(ANSWERED_BY);
  });

  it('[FOOD-017] a lookup says so when the packaged list is silent and Open Food Facts does not know the code', async () => {
    food.packagedList.neverAnswers();
    const { answer, ms } = await timed(food.lookUp(SOUP.barcode!));
    expect(refusal(answer)).toBe('502 upstream');
    expect(ms).toBeLessThanOrEqual(ANSWERED_BY);
  });

  it('[FOOD-017] a lookup says so once, not after 8 seconds for each, when both are silent', async () => {
    food.packagedList.neverAnswers();
    food.openFoodFacts.neverAnswers();
    const { answer, ms } = await timed(food.lookUp(BISCUITS.barcode!));
    expect(refusal(answer)).toBe('502 upstream');
    expect(ms).toBeLessThanOrEqual(ANSWERED_BY);
  });

  it('[FOOD-017] a lookup has 8 seconds for all sources together, also when the first one took 7 of them', async () => {
    food.packagedList.answersAfter(7_000);
    food.openFoodFacts.neverAnswers();
    const { answer, ms } = await timed(food.lookUp(BISCUITS.barcode!));
    expect(refusal(answer)).toBe('502 upstream');
    expect(ms).toBeLessThanOrEqual(ANSWERED_BY);
  });

  it('[FOOD-017] a silent Open Food Facts does not hold up a food in the packaged list', async () => {
    food.openFoodFacts.neverAnswers();
    const { answer, ms } = await timed(food.lookUp(SOUP.barcode!));
    expect(found(answer).name).toBe('Tomato Soup');
    expect(ms).toBeLessThan(1_000);
  });

  it('[FOOD-017] a silent Open Food Facts does not hold up a search', async () => {
    food.openFoodFacts.neverAnswers();
    const { answer, ms } = await timed(food.search('tomato soup'));
    expect(hits(answer).map((i) => i.name)).toEqual(['Tomato Soup']);
    expect(ms).toBeLessThan(1_000);
  });
});

describe('a source that answers after 7 seconds', () => {
  it('[FOOD-017] still gives the foods of a search', async () => {
    food.packagedList.answersAfter(7_000);
    const { answer } = await timed(food.search('tomato soup'));
    expect(hits(answer).map((i) => i.name)).toEqual(['Tomato Soup']);
  });

  it('[FOOD-017] still gives the food of a barcode', async () => {
    food.openFoodFacts.answersAfter(7_000);
    const { answer } = await timed(food.lookUp(BISCUITS.barcode!));
    expect(found(answer).name).toBe('Spiced biscuits');
  });
});

describe('the packaged list is down', () => {
  it('[FOOD-017] a search says the source could not be reached, not that there are no foods', async () => {
    food.packagedList.isDown();
    expect(refusal(await food.search('tomato soup'))).toBe('502 upstream');
  });

  it('[FOOD-017] a lookup says so too, not that nobody knows the code', async () => {
    food.packagedList.isDown();
    expect(refusal(await food.lookUp(SOUP.barcode!))).toBe('502 upstream');
  });
});

describe('Open Food Facts is down', () => {
  it('[FOOD-017] a lookup says the source could not be reached, not that nobody knows the code', async () => {
    food.openFoodFacts.isDown();
    expect(refusal(await food.lookUp(BISCUITS.barcode!))).toBe('502 upstream');
  });

  it('[FOOD-017] the same lookup works once it is back', async () => {
    food.openFoodFacts.isDown();
    await food.lookUp(BISCUITS.barcode!);
    food.openFoodFacts.answersWell();
    expect(found(await food.lookUp(BISCUITS.barcode!)).name).toBe('Spiced biscuits');
  });
});
