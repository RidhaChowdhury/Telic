import { canAdd, switchUnit, typeAmount, type WaterAmount } from '@/domain/water';

/** The keypad on the water sheet. Bottle-Rules: any amount to one decimal, up to 160 oz, kept in milliliters. */
const OZ_LIMIT = 'The most for one entry is 160 oz.';
const ML_LIMIT = 'The most for one entry is 4,730 ml.';

const millilitres = (a: WaterAmount) => a.ml ?? NaN;
/** The number on screen, with or without a thousands comma. */
const shown = (a: WaterAmount) => Number(a.text.replace(/,/g, ''));

describe('the limit for one entry', () => {
  it.each([
    ['160.1', 'oz', OZ_LIMIT],
    ['161', 'oz', OZ_LIMIT],
    ['99999', 'oz', OZ_LIMIT],
    ['4731', 'ml', ML_LIMIT],
    ['99999', 'ml', ML_LIMIT],
  ] as const)('[WATER-003] %s %s keeps Done off and shows the limit', (text, unit, message) => {
    const amount = typeAmount(text, unit);
    expect(canAdd(amount)).toBe(false);
    expect(amount.message).toBe(message);
  });

  it('[WATER-003] an amount over the limit gives nothing that could be saved', () => {
    expect(typeAmount('160.1', 'oz').ml).toBeNull();
    expect(typeAmount('4731', 'ml').ml).toBeNull();
  });

  it('[WATER-003] what was typed stays on screen when it is over the limit', () => {
    expect(typeAmount('160.1', 'oz')).toMatchObject({ text: '160.1', unit: 'oz' });
  });

  it.each([
    ['160', 'oz'],
    ['159.9', 'oz'],
    ['4730', 'ml'],
  ] as const)('[WATER-003] %s %s is allowed, with no message', (text, unit) => {
    const amount = typeAmount(text, unit);
    expect(canAdd(amount)).toBe(true);
    expect(amount.message).toBeNull();
  });

  it.each(['', '0', '.'])('[WATER-003] "%s" keeps Done off without a limit message', (text) => {
    const amount = typeAmount(text, 'oz');
    expect(canAdd(amount)).toBe(false);
    expect(amount.message).toBeNull();
  });

  it('[WATER-003] a comma as decimal sign counts as one', () => {
    expect(millilitres(typeAmount('12,5', 'oz'))).toBeCloseTo(12.5 * 29.5735, 0);
    expect(typeAmount('160,1', 'oz').message).toBe(OZ_LIMIT);
  });
});

describe('ounces and milliliters', () => {
  it.each(['1', '8', '12.3', '16', '16.9', '33.8', '99.9', '160'])(
    '[WATER-004] %s oz, switched to milliliters and back, is the same number',
    (text) => {
      const back = switchUnit(switchUnit(typeAmount(text, 'oz'), 'ml'), 'oz');
      expect(back).toMatchObject({ text, unit: 'oz', message: null });
      expect(canAdd(back)).toBe(true);
    },
  );

  it('[WATER-004] switching ten times does not move the number', () => {
    let amount = typeAmount('12.3', 'oz');
    for (let i = 0; i < 10; i += 1) amount = switchUnit(switchUnit(amount, 'ml'), 'oz');
    expect(amount.text).toBe('12.3');
  });

  it('[WATER-004] an amount typed in ounces is kept in milliliters', () => {
    expect(Math.abs(millilitres(typeAmount('16', 'oz')) - 473.176)).toBeLessThanOrEqual(0.5);
  });

  it('[WATER-004] an amount typed in milliliters is kept as it is', () => {
    expect(millilitres(typeAmount('500', 'ml'))).toBe(500);
  });

  it('[WATER-004] in milliliters, 16 oz reads as 473', () => {
    const amount = switchUnit(typeAmount('16', 'oz'), 'ml');
    expect(amount.unit).toBe('ml');
    expect(Math.abs(shown(amount) - 473.176)).toBeLessThanOrEqual(0.5);
  });

  it('[WATER-004] switching the unit does not change what is saved', () => {
    const typed = typeAmount('12.3', 'oz');
    const switched = switchUnit(typed, 'ml');
    expect(Math.abs(millilitres(switched) - millilitres(typed))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(millilitres(switchUnit(switched, 'oz')) - millilitres(typed))).toBeLessThanOrEqual(0.5);
  });

  it('[WATER-004] an empty field stays empty when the unit is switched', () => {
    expect(switchUnit(typeAmount('', 'oz'), 'ml')).toMatchObject({ text: '', unit: 'ml' });
  });
});
