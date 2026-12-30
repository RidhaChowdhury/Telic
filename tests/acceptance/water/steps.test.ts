import { addTitle, stepAmount, switchUnit, typeAmount } from '@/domain/water';

/**
 * Plus and minus on the water sheet. The PRD names plus, the drawing Bottle-Rules gives the same steps for minus.
 * How far the buttons go with a bottle of your own is not in the PRD, so no test looks at it.
 */
const after = (text: string, unit: 'oz' | 'ml', direction: 1 | -1) => {
  const amount = stepAmount(typeAmount(text, unit), direction);
  return `${amount.text.replace(/,/g, '')} ${amount.unit}`;
};

describe('plus and minus in ounces', () => {
  it.each([
    ['38', '40'],
    ['40', '44'],
    ['44', '48'],
    ['0', '2'],
    ['16', '18'],
  ])('[WATER-002] plus from %s is %s', (from, to) => {
    expect(after(from, 'oz', 1)).toBe(`${to} oz`);
  });

  it.each([
    ['48', '44'],
    ['44', '40'],
    ['40', '38'],
    ['2', '0'],
  ])('[WATER-002] minus from %s is %s', (from, to) => {
    expect(after(from, 'oz', -1)).toBe(`${to} oz`);
  });

  it('[WATER-002] minus from 0 stays 0', () => {
    expect(after('0', 'oz', -1)).toBe('0 oz');
  });
});

describe('plus and minus in milliliters', () => {
  it.each([
    ['0', '50'],
    ['500', '550'],
    ['1150', '1200'],
    ['1200', '1300'],
    ['1300', '1400'],
  ])('[WATER-002] plus from %s is %s', (from, to) => {
    expect(after(from, 'ml', 1)).toBe(`${to} ml`);
  });

  it.each([
    ['1300', '1200'],
    ['1200', '1150'],
    ['50', '0'],
  ])('[WATER-002] minus from %s is %s', (from, to) => {
    expect(after(from, 'ml', -1)).toBe(`${to} ml`);
  });
});

describe('what a step saves', () => {
  it('[WATER-002] 40 oz reached with plus is the same amount as 40 oz typed', () => {
    const stepped = stepAmount(typeAmount('38', 'oz'), 1);
    expect(stepped.ml).toBeCloseTo(typeAmount('40', 'oz').ml ?? NaN, 6);
  });

  it('[WATER-002] after a change of unit, the steps are those of the new unit', () => {
    const metric = switchUnit(typeAmount('500', 'ml'), 'oz');
    expect(stepAmount(switchUnit(metric, 'ml'), 1)).toMatchObject({ text: '550', unit: 'ml' });
  });
});

/** That the button then does nothing is proven in .maestro/accept/water-sheet.yml. */
describe('the button at zero', () => {
  it.each(['oz', 'ml'] as const)('[WATER-005] says Nothing to add at 0 %s', (unit) => {
    expect(addTitle(typeAmount('0', unit))).toBe('Nothing to add');
  });
});
