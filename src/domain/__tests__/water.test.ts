import {
  addTitle,
  amountOf,
  canAdd,
  formatDrink,
  formatWater,
  ofTarget,
  spokenAmount,
  startAmount,
  stepAmount,
  switchUnit,
  typeAmount,
  typed,
  type WaterUnit,
} from '../water';

const step = (text: string, unit: WaterUnit, dir: 1 | -1) => stepAmount(typeAmount(text, unit), dir).text;

describe('typing an amount', () => {
  it('keeps one decimal and drops the rest', () => {
    expect(typeAmount('12.34', 'oz').text).toBe('12.3');
    expect(typeAmount('12.', 'oz')).toMatchObject({ text: '12.', message: null });
  });

  it('loses a decimal point that nothing followed, once it is done', () => {
    const texts = ['8.', '8,', '8.5', '16'].map((t) => typed(typeAmount(t, 'oz')).text);
    expect(texts).toEqual(['8', '8', '8.5', '16']);
  });

  it('cannot add less than the records take', () => {
    expect(canAdd(typeAmount('0.5', 'ml'))).toBe(false);
    expect(canAdd(typeAmount('0.1', 'oz'))).toBe(true);
  });

  it('gives back every amount in tenths of an ounce', () => {
    for (let i = 1; i <= 1600; i += 1) {
      const text = String(i / 10);
      expect(switchUnit(switchUnit(typeAmount(text, 'oz'), 'ml'), 'oz').text).toBe(text);
    }
  });

  it('keeps a decimal typed in milliliters', () => {
    expect(switchUnit(switchUnit(typeAmount('12.5', 'ml'), 'oz'), 'ml').text).toBe('12.5');
  });
});

describe('the limit in the other unit', () => {
  it('160 oz reads as 4730 ml, can still be added, and stores what was typed', () => {
    const a = switchUnit(typeAmount('160', 'oz'), 'ml');
    expect(a).toMatchObject({ text: '4730', message: null });
    expect(a.ml).toBeCloseTo(4731.76, 2);
    expect(canAdd(a)).toBe(true);
  });

  it('an amount over the limit is over it in both units', () => {
    expect(switchUnit(typeAmount('4731', 'ml'), 'oz')).toEqual({
      text: '160.1',
      unit: 'oz',
      ml: null,
      message: 'The most for one entry is 160 oz.',
    });
    expect(switchUnit(typeAmount('161', 'oz'), 'ml')).toMatchObject({
      text: '4761',
      message: 'The most for one entry is 4,730 ml.',
    });
  });
});

describe('plus and minus', () => {
  it.each([
    ['16', 'oz', 1, '18'],
    ['16', 'oz', -1, '14'],
    ['38', 'oz', 1, '40'],
    ['40', 'oz', 1, '44'],
    ['44', 'oz', -1, '40'],
    ['41', 'oz', -1, '40'],
    ['40', 'oz', -1, '38'],
    ['16.9', 'oz', 1, '18.9'],
    ['1', 'oz', -1, '0'],
    ['159', 'oz', 1, '160'],
    ['160', 'oz', 1, '160'],
    ['0', 'oz', -1, '0'],
    ['', 'oz', 1, '2'],
    ['500', 'ml', 1, '550'],
    ['1200', 'ml', 1, '1300'],
    ['1300', 'ml', -1, '1200'],
    ['4700', 'ml', 1, '4730'],
  ] as const)('%s %s, %i, is %s', (text, unit, dir, next) => {
    expect(step(text, unit, dir)).toBe(next);
  });
});

describe('words', () => {
  it('starts at a common bottle', () => {
    expect(startAmount('oz')).toMatchObject({ text: '16', unit: 'oz' });
    expect(startAmount('ml')).toMatchObject({ text: '500', ml: 500 });
  });

  it('names the amount on the button and aloud', () => {
    expect(addTitle(startAmount('oz'))).toBe('Add 16 oz');
    expect(addTitle(typeAmount('12,5', 'oz'))).toBe('Add 12.5 oz');
    expect(addTitle(typeAmount('4730', 'ml'))).toBe('Add 4,730 ml');
    expect(addTitle(typeAmount('0', 'oz'))).toBe('Nothing to add');
    expect(addTitle(typeAmount('161', 'oz'))).toBe('Nothing to add');
    expect(spokenAmount(startAmount('oz'))).toBe('16 ounces');
    expect(spokenAmount(startAmount('ml'))).toBe('500 milliliters');
    expect(spokenAmount(typeAmount('1', 'oz'))).toBe('1 ounce');
    expect(spokenAmount(typeAmount('', 'oz'))).toBe('0 ounces');
  });

  it('writes totals in whole numbers and one drink as it was typed', () => {
    expect(formatWater(473.176, 'oz')).toBe('16 oz');
    expect(formatWater(0, 'oz')).toBe('0 oz');
    expect(formatWater(2500, 'ml')).toBe('2,500 ml');
    expect(ofTarget(473.176, 2500, 'oz')).toBe('16 oz of 85 oz');
    expect(formatDrink(typeAmount('16.9', 'oz').ml ?? 0, 'oz')).toBe('16.9 oz');
    expect(amountOf(250, 'oz').text).toBe('8.5');
  });

  it('adding 16 oz always moves the rounded total by 16', () => {
    const ml = startAmount('oz').ml ?? 0;
    for (let from = 0; from <= 3000; from += 1)
      expect(parseInt(formatWater(from + ml, 'oz').replace(',', ''), 10)).toBe(parseInt(formatWater(from, 'oz'), 10) + 16);
  });
});
