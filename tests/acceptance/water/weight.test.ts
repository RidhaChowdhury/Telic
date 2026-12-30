import { canAdd, formatWeight, stepWeight, typeWeight, weightSheetText, type WeightAmount } from '@/domain/weight';

import { appTexts } from '../safety/app-text';

/**
 * The weight sheet, with the names of the water sheet's rules.
 *
 *   typeWeight(text, unit)          -> { text, unit, kg }: what was entered. `kg` is null when it may not be saved
 *   canAdd(amount)                  -> whether Add saves it
 *   stepWeight(amount, by)          -> after a tap on -1, -0.2, +0.2 or +1, in the person's own unit
 *   formatWeight(kg, unit)          -> "171.6 lb", as every other screen shows a stored weight
 *   weightSheetText({ amount, last, today })
 *       last   the weigh-in before this one, { kg, day }, or null
 *       ->     an object with every text of the sheet that depends on them, spoken labels too, as strings under any names
 */
const KG_PER_LB = 0.45359237;
const kilos = (a: WeightAmount) => a.kg ?? NaN;
/** The number in a text such as "1,234.5 lb". */
const number = (text: string) => Number(text.replace(/[^\d.]/g, ''));

describe('what may be entered', () => {
  it.each([
    ['50', 'lb'],
    ['50.1', 'lb'],
    ['171.6', 'lb'],
    ['699.9', 'lb'],
    ['700', 'lb'],
    ['23', 'kg'],
    ['77.8', 'kg'],
    ['318', 'kg'],
  ] as const)('[WATER-012] %s %s is accepted', (text, unit) => {
    expect(canAdd(typeWeight(text, unit))).toBe(true);
  });

  it.each([
    ['49.9', 'lb'],
    ['700.1', 'lb'],
    ['99999', 'lb'],
    ['0', 'lb'],
    ['', 'lb'],
    ['.', 'lb'],
    ['22.9', 'kg'],
    ['318.1', 'kg'],
    ['700', 'kg'],
    ['0', 'kg'],
  ] as const)('[WATER-012] "%s" %s is refused, and gives nothing that could be saved', (text, unit) => {
    const amount = typeWeight(text, unit);
    expect(canAdd(amount)).toBe(false);
    expect(amount.kg).toBeNull();
  });

  it('[WATER-012] what was entered stays on screen when it is refused', () => {
    expect(typeWeight('700.1', 'lb')).toMatchObject({ text: '700.1', unit: 'lb' });
  });

  it('[WATER-012] a comma as decimal sign counts as one', () => {
    expect(kilos(typeWeight('171,6', 'lb'))).toBeCloseTo(171.6 * KG_PER_LB, 2);
    expect(canAdd(typeWeight('700,1', 'lb'))).toBe(false);
  });

  it.each([
    ['700', 'lb', 1],
    ['699.9', 'lb', 0.2],
    ['50', 'lb', -1],
    ['50.1', 'lb', -0.2],
  ] as const)('[WATER-012] a tap from %s %s cannot save a weight outside the limits', (from, unit, by) => {
    const next = stepWeight(typeWeight(from, unit), by);
    const saved = canAdd(next) ? number(next.text) : 100;
    expect(saved).toBeGreaterThanOrEqual(50);
    expect(saved).toBeLessThanOrEqual(700);
  });
});

/** The taps themselves, saving and Settings are proven in .maestro/accept/weight.yml. */
describe('the weight that is saved', () => {
  it.each([
    [1, 172.6],
    [-1, 170.6],
    [0.2, 171.8],
    [-0.2, 171.4],
  ])('[WATER-011] 171.6 lb changed by %s is %s', (by, to) => {
    const next = stepWeight(typeWeight('171.6', 'lb'), by);
    expect(number(next.text)).toBe(to);
    expect(kilos(next)).toBeCloseTo(to * KG_PER_LB, 2);
  });

  it('[WATER-011] a hundred taps on +0.2 are 20 lb, with no odd digits', () => {
    let amount = typeWeight('171.6', 'lb');
    for (let i = 0; i < 100; i += 1) amount = stepWeight(amount, 0.2);
    expect(amount.text).toBe('191.6');
  });

  it('[WATER-011] is kept in kilograms', () => {
    expect(kilos(typeWeight('171.6', 'lb'))).toBeCloseTo(77.836, 2);
    expect(kilos(typeWeight('77.8', 'kg'))).toBeCloseTo(77.8, 6);
  });

  it('[WATER-011] reads the same on every screen as it was entered, for every tenth of a pound', () => {
    const changed: string[] = [];
    for (let tenths = 500; tenths <= 7000; tenths += 1) {
      const shown = formatWeight(kilos(typeWeight(String(tenths / 10), 'lb')), 'lb');
      if (number(shown) !== tenths / 10 || !shown.endsWith(' lb')) changed.push(`${tenths / 10}: ${shown}`);
    }
    expect(changed).toEqual([]);
  });

  it('[WATER-011] is shown in kilograms to somebody who uses them', () => {
    expect(formatWeight(kilos(typeWeight('171.6', 'lb')), 'kg')).toBe('77.8 kg');
  });
});

const TODAY = '2026-12-30';
const YESTERDAY = '2026-12-29';
/** "up", "Up" and "up." but not "update" or "cup". */
const JUDGES = /\b(up|down|better|worse)\b/i;
const sheet = (text: string, unit: 'lb' | 'kg', last: { kg: number; day: string } | null) =>
  Object.values(weightSheetText({ amount: typeWeight(text, unit), last, today: TODAY }))
    .filter((value) => typeof value === 'string')
    .join(' | ');

describe('the words of the weight sheet', () => {
  it.each([
    ['a little lower', '171.4', 'lb'],
    ['a little higher', '171.8', 'lb'],
    ['much lower', '140.2', 'lb'],
    ['much higher', '230.4', 'lb'],
    ['the same', '171.6', 'lb'],
    ['lower, in kilograms', '77.2', 'kg'],
    ['higher, in kilograms', '78.4', 'kg'],
  ] as const)('[WATER-013] a new weight that is %s is not called up, down, better or worse', (_, text, unit) => {
    const words = sheet(text, unit, { kg: 171.6 * KG_PER_LB, day: YESTERDAY });
    // The new weight and the one before are both there, so the words were really written.
    expect(words).toContain(`${text} ${unit}`);
    expect(words).toContain(unit === 'lb' ? '171.6 lb' : '77.8 kg');
    expect(words).not.toMatch(JUDGES);
  });

  it('[WATER-013] a first weight is not compared with anything', () => {
    const words = sheet('171.6', 'lb', null);
    expect(words).toContain('171.6 lb');
    expect(words).not.toMatch(JUDGES);
    expect(words).not.toMatch(/yesterday|null|undefined|NaN/i);
  });

  it('[WATER-013] no text written in the code of the sheet says it, spoken hints too', () => {
    const texts = appTexts().filter(({ at }) => /^src\/(ui\/weight\/|app\/add\/weight\.tsx|domain\/weight\.ts)/.test(at));
    expect(texts.some(({ at }) => !at.startsWith('src/domain/'))).toBe(true);
    expect(texts.filter(({ text }) => JUDGES.test(text))).toEqual([]);
  });
});
