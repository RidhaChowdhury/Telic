import {
  brand,
  expectBrandsNotReached,
  foodPhone,
  logged,
  OFFLINE_LINE,
  putAway,
  typedByHand,
  wait,
  type FoodPhone,
} from './food-phone';

/**
 * FOOD-017, the phone's part: with signal, but no answer about brands. The server gives up on a source after 8 seconds and
 * says so (slow-source.test.ts). When the server itself is silent the phone may wait a little longer, 10 seconds, so that
 * the two never cross.
 */
const SOUP = brand('9003', 'Green pea soup');
const CODE = '099900000081';
const TOLD_BY = 11_000;

let phone: FoodPhone;
beforeEach(() => {
  phone = foodPhone();
  phone.mine.own = [typedByHand('salad', 'Greek salad')];
  phone.mine.entries = [logged(brand('9001', 'Greek yogurt, plain 2%'), '2026-12-29T08:10:00.000Z')];
  phone.source.finds.set('gre', [SOUP]).set('green', [SOUP]);
});
afterEach(putAway);

describe('a search', () => {
  it('[FOOD-017] shows what the phone found at once, without waiting for brands', async () => {
    phone.source.neverAnswers();
    const search = phone.openSearch();
    await search.type('gre');
    expect(search.names()).toHaveLength(6);
  });

  it('[FOOD-017] never answered: the rows and the words stay, and one line says brands could not be reached', async () => {
    phone.source.neverAnswers();
    const search = phone.openSearch();
    await search.type('gre');
    const { rows } = search.shown();
    await wait(TOLD_BY);
    expect(search.shown()).toMatchObject({ typed: 'gre', rows });
    expectBrandsNotReached(search.shown().line);
  });

  it.each([
    [502, 'upstream'],
    [500, 'server_error'],
  ])('[FOOD-017] refused with %s %s: the rows and the words stay, and the line shows', async (status, error) => {
    phone.source.fails(status, error);
    const search = phone.openSearch();
    await search.type('gre');
    const { rows } = search.shown();
    await wait(1_000);
    expect(search.shown()).toMatchObject({ typed: 'gre', rows });
    expectBrandsNotReached(search.shown().line);
  });

  it('[FOOD-017] asked too often: the rows and the words stay', async () => {
    phone.source.fails(429, 'rate_limited');
    const search = phone.openSearch();
    await search.type('gre');
    const { rows } = search.shown();
    await wait(1_000);
    expect(search.shown()).toMatchObject({ typed: 'gre', rows });
  });

  it('[FOOD-017] says it also when the phone found nothing', async () => {
    phone.source.fails(502, 'upstream');
    const search = phone.openSearch();
    await search.typeAndWait('kvass');
    expect(search.shown()).toMatchObject({ typed: 'kvass', rows: [] });
    expectBrandsNotReached(search.shown().line);
  });

  it('[FOOD-017] answered after 7 seconds: the brands show, and the line never did', async () => {
    phone.source.answersAfter(7_000);
    const search = phone.openSearch();
    await search.type('gre');
    for (let s = 0; s < 6; s += 1) {
      await wait(1_000);
      expect(search.shown().line).toBeNull();
    }
    await wait(2_000);
    expect(search.shown().line).toBeNull();
    expect(search.names()).toContain(SOUP.name);
  });

  it('[FOOD-017] works again with the next letter, and the line goes', async () => {
    phone.source.fails(502, 'upstream');
    const search = phone.openSearch();
    await search.typeAndWait('gre');
    phone.source.answersWell();
    await search.typeAndWait('green');
    expect(search.shown().line).toBeNull();
    expect(search.names()).toContain(SOUP.name);
  });

  // The server searches from two letters on, so one letter is not a question that failed.
  it.each(['g', '', '   '])('[FOOD-017] for "%s" shows no line', async (typed) => {
    const search = phone.openSearch();
    await search.typeAndWait(typed);
    expect(search.shown().line).toBeNull();
  });
});

describe('a barcode that is not one of their own foods', () => {
  it('[FOOD-017] never answered: says that brands could not be reached, and not that nobody knows it', async () => {
    phone.source.neverAnswers();
    const { item, line, ms } = await phone.scan(CODE);
    expect(item).toBeNull();
    expectBrandsNotReached(line);
    expect(ms).toBeLessThanOrEqual(TOLD_BY);
  });

  it('[FOOD-017] refused with 502 upstream: says the same', async () => {
    phone.source.fails(502, 'upstream');
    const { item, line } = await phone.scan(CODE);
    expect(item).toBeNull();
    expectBrandsNotReached(line);
  });

  it('[FOOD-017] with no signal: says that the phone is offline', async () => {
    phone.source.offline = true;
    expect(await phone.scan(CODE)).toMatchObject({ item: null, line: OFFLINE_LINE });
  });

  it('[FOOD-017] answered after 7 seconds: is found', async () => {
    phone.source.knows.set(CODE, SOUP);
    phone.source.answersAfter(7_000);
    expect(await phone.scan(CODE)).toMatchObject({ item: SOUP, line: null });
  });
});
