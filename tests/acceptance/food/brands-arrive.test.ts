import { brand, foodPhone, logged, putAway, typedByHand, wait, type FoodPhone } from './food-phone';

/** FOOD-042. Given the phone's own results are on screen, when brands arrive from the server, then they go underneath. */
const YOGURT = brand('9001', 'Greek yogurt, plain 2%');
const SOUP = brand('9003', 'Green pea soup');
const SMOOTHIE = brand('9004', 'Green smoothie');

let phone: FoodPhone;
beforeEach(() => {
  phone = foodPhone();
  phone.mine.own = [typedByHand('salad', 'Greek salad')];
  phone.mine.entries = [logged(YOGURT, '2026-12-29T08:10:00.000Z')];
});
afterEach(putAway);

describe('brands that arrive', () => {
  it('[FOOD-042] go under the rows that were there, and none of those moves', async () => {
    phone.source.finds.set('gre', [SOUP, SMOOTHIE]);
    phone.source.answersAfter(3_000);
    const search = phone.openSearch();
    await search.type('gre');
    const before = search.names();
    expect(before).toHaveLength(6);
    await wait(4_000);
    expect(search.names()).toEqual([...before, SOUP.name, SMOOTHIE.name]);
  });

  it('[FOOD-042] go under them also when a brand is a better match', async () => {
    phone.source.finds.set('protein bar', [brand('9005', 'Protein bar', { popularity: 1 })]);
    const search = phone.openSearch();
    await search.type('protein bar');
    expect(search.names()).toEqual(['Protein bar, plain']);
    await wait(4_000);
    expect(search.names()).toEqual(['Protein bar, plain', 'Protein bar']);
  });

  it('[FOOD-042] go under them also when there are more than fit on the screen', async () => {
    const many = Array.from({ length: 50 }, (_, i) => brand(`95${i}`, `Green soup ${i + 1}`));
    phone.source.finds.set('gre', many);
    const search = phone.openSearch();
    await search.type('gre');
    const before = search.names();
    await wait(4_000);
    expect(search.names().slice(0, before.length)).toEqual(before);
    expect(search.names().slice(before.length)).toContain('Green soup 1');
  });

  it('[FOOD-042] do not bring a food a second time that is already on screen as the person’s own', async () => {
    phone.source.finds.set('gre', [YOGURT, SOUP]);
    const search = phone.openSearch();
    await search.type('gre');
    const before = search.names();
    await wait(4_000);
    expect(search.names()).toEqual([...before, SOUP.name]);
  });

  it('[FOOD-042] are all there is when the phone found nothing', async () => {
    phone.source.finds.set('kvass', [brand('9006', 'Kvass, bread')]);
    const search = phone.openSearch();
    await search.type('kvass');
    expect(search.names()).toEqual([]);
    await wait(4_000);
    expect(search.names()).toEqual(['Kvass, bread']);
  });
});

describe('no brands', () => {
  it('[FOOD-042] leaves the rows as they were, with no line', async () => {
    const search = phone.openSearch();
    await search.type('gre');
    const before = search.names();
    await wait(4_000);
    expect(search.names()).toEqual(before);
    expect(search.shown().line).toBeNull();
  });
});

describe('brands for words that were changed since', () => {
  it('[FOOD-042] do not show', async () => {
    phone.source.finds.set('gre', [SOUP]);
    phone.source.answersAfter(3_000);
    const search = phone.openSearch();
    await search.typeAndWait('gre');
    await search.type('egg');
    await wait(4_000);
    expect(search.names()).toEqual(['Egg, large']);
  });

  it('[FOOD-042] do not push away the ones for the words that stand there, when they arrive later', async () => {
    phone.source.finds.set('gre', [SOUP]).set('egg', [brand('9007', 'Egg bites')]);
    phone.source.answersAfter(3_000);
    const search = phone.openSearch();
    await search.typeAndWait('gre');
    phone.source.answersWell();
    await search.typeAndWait('egg');
    expect(search.names()).toEqual(['Egg, large', 'Egg bites']);
    await wait(4_000);
    expect(search.names()).toEqual(['Egg, large', 'Egg bites']);
  });
});
