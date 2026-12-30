import { brand, foodPhone, logged, putAway, typedByHand, type FoodPhone } from './food-phone';

/**
 * FOOD-044, the phone's part: own foods come first, then the server is asked, which has the order of the rest
 * (barcode-order.test.ts). The link to Open Food Facts is drawn by the food panel, from `source` and the code in `key`.
 */
const US = '099900000050'; // 12 digits under a US barcode. An iPhone reads them as 13, with a 0 in front.
const EU = '8719990000069';
const IN_LIST = brand('9001', 'Tomato soup', { barcode: US });
const MY_LABEL = typedByHand('soup', 'Tomato soup, my label', { barcode: US });

let phone: FoodPhone;
beforeEach(() => {
  phone = foodPhone();
  phone.source.knows.set(US, IN_LIST).set(`0${US}`, IN_LIST);
});
afterEach(putAway);

describe('a barcode the person has', () => {
  it('[FOOD-044] is their own food, and the server is not asked', async () => {
    phone.mine.own = [MY_LABEL];
    expect(await phone.scan(US)).toMatchObject({ item: MY_LABEL.item, line: null });
    expect(phone.source.asked).toEqual([]);
  });

  it('[FOOD-044] is the label they typed, also after they logged the food from the list', async () => {
    phone.mine.own = [MY_LABEL];
    phone.mine.entries = [logged(IN_LIST, '2026-12-30T12:00:00.000Z')];
    expect((await phone.scan(US)).item).toEqual(MY_LABEL.item);
  });

  it.each([
    ['saved with 12 digits, read with 13', US, `0${US}`],
    ['saved with 13 digits, read with 12', `0${US}`, US],
  ])('[FOOD-044] is their own food when it was %s', async (_, saved, read) => {
    phone.mine.own = [typedByHand('soup', 'Tomato soup, my label', { barcode: saved })];
    expect((await phone.scan(read)).item?.name).toBe('Tomato soup, my label');
  });

  it('[FOOD-044] is found with no signal: a label they typed, and a food they logged before', async () => {
    const biscuits = brand('9008', 'Spiced biscuits', { barcode: EU });
    phone.mine.own = [MY_LABEL];
    phone.mine.entries = [logged(biscuits, '2026-12-20T16:00:00.000Z')];
    phone.source.offline = true;
    expect(await phone.scan(US)).toMatchObject({ item: MY_LABEL.item, line: null });
    expect(await phone.scan(EU)).toMatchObject({ item: biscuits, line: null });
  });
});

describe('a barcode the person does not have', () => {
  beforeEach(() => {
    phone.mine.own = [typedByHand('salad', 'Greek salad')];
  });

  it('[FOOD-044] is what the server says it is, with everything the link to Open Food Facts needs', async () => {
    const biscuits = brand('0', 'Spiced biscuits', { key: `off:${EU}`, source: 'off', mark: undefined, barcode: EU });
    phone.source.knows.set(EU, biscuits);
    expect((await phone.scan(EU)).item).toMatchObject({ key: `off:${EU}`, source: 'off', name: 'Spiced biscuits', barcode: EU });
  });

  it('[FOOD-044] is asked of our server only', async () => {
    await phone.scan(US);
    expect(phone.source.asked).toHaveLength(1);
    expect(phone.source.elsewhere).toEqual([]);
  });

  it('[FOOD-044] that nobody knows is not found, with no line about the connection', async () => {
    expect(await phone.scan('099900000098')).toMatchObject({ item: null, line: null });
  });
});
