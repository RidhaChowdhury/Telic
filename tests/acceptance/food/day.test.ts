import { FoodTarget } from '@/contracts/entities/recovery';
import { dayText, dayTotals, macroTargets, targetText } from '@/domain/food';

import { ate, eaten, food, madeUp, YOGURT } from './food';

/**
 * The numbers of Food day. dayTotals adds and never rounds. dayText and targetText are what every screen and the
 * coach show, and the only place that rounds.
 */
const TARGET = { kcal: 2800, proteinG: 140, carbsG: 371, fatG: 84 };
const number = (text: string) => Number(/[\d,]+/.exec(text)?.[0].replace(/,/g, '') ?? NaN);
const MACROS = ['proteinG', 'carbsG', 'fatG'] as const;
const PARTS = ['kcal', ...MACROS] as const;

describe("the day's totals", () => {
  it('[FOOD-031] are the sum of the entries', () => {
    const day = [eaten(YOGURT, 1.5), ate(705, 48, 68, 24)];
    const total = dayTotals(day);
    expect(total.kcal).toBeCloseTo(960, 6);
    expect(total.proteinG).toBeCloseTo(82.5, 6);
    expect(total.carbsG).toBeCloseTo(81.5, 6);
    expect(total.fatG).toBeCloseTo(31.5, 6);
  });

  it('[FOOD-031] are the sum for 500 made-up days, in any order', () => {
    const next = madeUp(31);
    for (let d = 0; d < 500; d += 1) {
      // Tenths and quarters, so the right answer can be counted in whole numbers.
      const rows = Array.from({ length: next(25) }, () => ({ tenths: PARTS.map(() => next(9000)), quarters: next(40) }));
      const day = rows.map(({ tenths: [k = 0, p = 0, c = 0, f = 0], quarters }) =>
        eaten(food('Food', '1 serving', null, { kcal: k / 10, proteinG: p / 10, carbsG: c / 10, fatG: f / 10 }), quarters / 4),
      );
      for (const total of [dayTotals(day), dayTotals([...day].reverse())]) {
        PARTS.forEach((part, i) => {
          const right = rows.reduce((sum, r) => sum + (r.tenths[i] ?? 0) * r.quarters, 0) / 40;
          expect(total[part]).toBeCloseTo(right, 6);
        });
      }
    }
  });

  it('[FOOD-031] are zero with nothing logged, and the target shows in full', () => {
    expect(dayTotals([])).toMatchObject({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
    expect(dayText(dayTotals([]), TARGET)).toEqual({
      kcal: '2,800 kcal left',
      proteinG: '140 g left',
      carbsG: '371 g left',
      fatG: '84 g left',
    });
  });

  it('[FOOD-031] keep what is known when one food has no macros', () => {
    const total = dayTotals([ate(450), ate(300, 20, 30, 10)]);
    expect(total).toMatchObject({ kcal: 750, proteinG: 20, carbsG: 30, fatG: 10 });
  });

  it('[FOOD-031] can be very large', () => {
    const total = dayTotals([ate(20000, 5000, 5000, 5000), ate(20000, 5000, 5000, 5000)]);
    expect(dayText(total, TARGET)).toEqual({
      kcal: '37,200 kcal over',
      proteinG: '9,860 g over',
      carbsG: '9,629 g over',
      fatG: '9,916 g over',
    });
  });
});

describe('rounding', () => {
  it('[FOOD-031] three foods of 100.4 kcal are 301, not 300', () => {
    expect(dayText(dayTotals([ate(100.4), ate(100.4), ate(100.4)]), null).kcal).toBe('301 kcal eaten');
  });

  it('[FOOD-031] three foods of 100.6 kcal are 302, not 303', () => {
    expect(dayText(dayTotals([ate(100.6), ate(100.6), ate(100.6)]), null).kcal).toBe('302 kcal eaten');
  });

  it('[FOOD-031] three foods with 0.4 g of each macro count as 1 g', () => {
    const crumbs = [ate(10, 0.4, 0.4, 0.4), ate(10, 0.4, 0.4, 0.4), ate(10, 0.4, 0.4, 0.4)];
    expect(dayText(dayTotals(crumbs), TARGET)).toMatchObject({ proteinG: '139 g left', carbsG: '370 g left', fatG: '83 g left' });
  });

  it('[FOOD-031] what is eaten and what is left always add up to the target', () => {
    for (let kcal = 0; kcal < 2800; kcal += 33.4) {
      const total = dayTotals([ate(kcal)]);
      const left = number(dayText(total, TARGET).kcal);
      expect(number(dayText(total, null).kcal) + left).toBe(2800);
    }
  });
});

describe('over the target', () => {
  const over = dayTotals([ate(3100, 160, 400, 90)]);

  it('[FOOD-037] 300 kcal over is said as a number, and so is each macro', () => {
    expect(dayText(over, TARGET)).toEqual({
      kcal: '300 kcal over',
      proteinG: '20 g over',
      carbsG: '29 g over',
      fatG: '6 g over',
    });
  });

  it('[FOOD-037] each number stands by itself: over in calories, with protein left', () => {
    expect(dayText(dayTotals([ate(3100, 100, 371, 84)]), TARGET)).toEqual({
      kcal: '300 kcal over',
      proteinG: '40 g left',
      carbsG: '0 g left',
      fatG: '0 g left',
    });
  });

  it.each([
    [2799, '1 kcal left'],
    [2800, '0 kcal left'],
    [2800.4, '0 kcal left'],
    [2801, '1 kcal over'],
    [4060, '1,260 kcal over'],
  ])('[FOOD-037] %s of 2,800 kcal reads "%s"', (kcal, text) => {
    expect(dayText(dayTotals([ate(kcal)]), TARGET).kcal).toBe(text);
  });

  it('[FOOD-037] the words do not get stronger as the number grows', () => {
    const wordsAt = (kcal: number) => dayText(dayTotals([ate(kcal)]), TARGET).kcal.replace(/[\d,]+/, 'N');
    expect([2801, 3100, 5000, 20000].map(wordsAt)).toEqual(Array(4).fill('N kcal over'));
  });

  it('[FOOD-037] no word judges', () => {
    const said = Object.values(dayText(over, TARGET)).join(' ').toLowerCase();
    const judging = [
      'lazy',
      'failed',
      'cheat',
      'bad',
      'guilt',
      'too much',
      'too many',
      'limit',
      'exceeded',
      'warning',
      'careful',
      'sorry',
      'oops',
      '!',
    ];
    expect(judging.filter((word) => said.includes(word))).toEqual([]);
  });
});

describe('one target, the same everywhere', () => {
  it('[FOOD-039] fat is 27% of the calories and carbs are the rest', () => {
    expect(macroTargets(2800, 140)).toEqual(TARGET);
  });

  it('[FOOD-039] reads the same in full and on a day with nothing logged', () => {
    expect(targetText(TARGET)).toEqual({ kcal: '2,800 kcal', proteinG: '140 g', carbsG: '371 g', fatG: '84 g' });
  });

  it('[FOOD-039] shows the same four numbers on every screen, for 500 made-up targets', () => {
    const next = madeUp(39);
    for (let i = 0; i < 500; i += 1) {
      const kcal = 1200 + next(38000) / 10;
      const target = macroTargets(kcal, 40 + next(200));
      const alone = targetText(target);
      const foodDay = dayText(dayTotals([]), target);
      expect(PARTS.map((p) => number(foodDay[p]))).toEqual(PARTS.map((p) => number(alone[p])));
    }
  });

  it('[FOOD-039] calories and protein are the ones the goal set, and the macros add up to them', () => {
    const next = madeUp(40);
    for (let i = 0; i < 500; i += 1) {
      const kcal = 1500 + 10 * next(300);
      const proteinG = 60 + 5 * next(20);
      const t = macroTargets(kcal, proteinG);
      expect(t).toMatchObject({ kcal, proteinG });
      // Grams are whole on screen, so a few calories of rounding are fine.
      expect(Math.abs(4 * t.proteinG + 4 * t.carbsG + 9 * t.fatG - kcal)).toBeLessThanOrEqual(7);
    }
  });

  it('[FOOD-039] a high protein target on few calories never makes another macro negative', () => {
    const t = macroTargets(1200, 250);
    expect(Math.min(...MACROS.map((m) => t[m]))).toBeGreaterThanOrEqual(0);
  });

  it('[FOOD-039] can be saved as the target every screen reads', () => {
    const record = { from: '2026-12-30', ...macroTargets(2800, 140), adjustKcal: 0, basis: { sex: 'male', restingKcal: 1780 } };
    expect(FoodTarget.safeParse(record).success).toBe(true);
  });

  it('[FOOD-039] with no target, no number to reach is shown', () => {
    expect(dayText(dayTotals([ate(1340)]), null).kcal).toBe('1,340 kcal eaten');
  });
});
