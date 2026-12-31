import { FoodTarget } from '@/contracts/entities/recovery';
import { dayHeadline, dayNumbers, dayTotals, macroTargets, targetNumbers } from '@/domain/food';

import { ate, eaten, food, madeUp, YOGURT } from './food';

/**
 * The numbers of Food day.
 * - dayTotals adds and never rounds.
 * - dayNumbers and targetNumbers are the one place that rounds. Each of the four has whole numbers for `eaten`,
 *   `target` and `left`, which is below 0 when the day is over. A screen puts its own words around them, such as
 *   "226 of 140 g" on Food-Day-Over or "met" on Food-Panel. Those words belong to the screens' tasks.
 * - dayHeadline is the big line of Food-Day and Food-Day-Over: "1,460 kcal left", "120 kcal over".
 */
const TARGET = { kcal: 2800, proteinG: 140, carbsG: 371, fatG: 84 };
const MACROS = ['proteinG', 'carbsG', 'fatG'] as const;
const PARTS = ['kcal', ...MACROS] as const;

/** Calories, protein, carbs and fat, each as [eaten, target, left]. */
const shown = (totals: ReturnType<typeof dayTotals>, target: typeof TARGET) =>
  PARTS.map((part) => {
    const { eaten: had, target: goal, left } = dayNumbers(totals, target)[part];
    // A number that is missing fails as NaN. Adding 0 makes -0 plain 0.
    return [had ?? NaN, goal ?? NaN, (left ?? NaN) + 0];
  });
const number = (text: string) => Number(/[\d,]+/.exec(text)?.[0].replace(/,/g, '') ?? NaN);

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
    expect(shown(dayTotals([]), TARGET)).toEqual([
      [0, 2800, 2800],
      [0, 140, 140],
      [0, 371, 371],
      [0, 84, 84],
    ]);
  });

  it('[FOOD-031] keep what is known when one food has no macros', () => {
    const total = dayTotals([ate(450), ate(300, 20, 30, 10)]);
    expect(total).toMatchObject({ kcal: 750, proteinG: 20, carbsG: 30, fatG: 10 });
  });

  it('[FOOD-031] can be very large', () => {
    const total = dayTotals([ate(20000, 5000, 5000, 5000), ate(20000, 5000, 5000, 5000)]);
    expect(dayHeadline(total, TARGET)).toBe('37,200 kcal over');
    expect(shown(total, TARGET)).toEqual([
      [40000, 2800, -37200],
      [10000, 140, -9860],
      [10000, 371, -9629],
      [10000, 84, -9916],
    ]);
  });
});

describe('rounding', () => {
  it('[FOOD-031] three foods of 100.4 kcal are 301, not 300', () => {
    expect(dayNumbers(dayTotals([ate(100.4), ate(100.4), ate(100.4)]), TARGET).kcal.eaten).toBe(301);
  });

  it('[FOOD-031] three foods of 100.6 kcal are 302, not 303', () => {
    expect(dayNumbers(dayTotals([ate(100.6), ate(100.6), ate(100.6)]), TARGET).kcal.eaten).toBe(302);
  });

  it('[FOOD-031] three foods with 0.4 g of each macro count as 1 g', () => {
    const crumbs = [ate(10, 0.4, 0.4, 0.4), ate(10, 0.4, 0.4, 0.4), ate(10, 0.4, 0.4, 0.4)];
    expect(shown(dayTotals(crumbs), TARGET)).toEqual([
      [30, 2800, 2770],
      [1, 140, 139],
      [1, 371, 370],
      [1, 84, 83],
    ]);
  });

  it('[FOOD-031] eaten, target and left are whole and agree, for 500 made-up days and targets in tenths', () => {
    const next = madeUp(32);
    const tenths = (top: number) => next(top * 10) / 10;
    for (let i = 0; i < 500; i += 1) {
      const total = dayTotals([
        ate(tenths(2500), tenths(120), tenths(300), tenths(80)),
        ate(tenths(2500), tenths(120), tenths(300), tenths(80)),
      ]);
      const target = { kcal: 1500 + tenths(2000), proteinG: 60 + tenths(140), carbsG: 100 + tenths(400), fatG: 40 + tenths(80) };
      shown(total, target).forEach(([had = NaN, goal = NaN, left = NaN], p) => {
        const part = PARTS[p] ?? 'kcal';
        expect([had, goal].every(Number.isInteger)).toBe(true);
        expect(Math.abs(had - total[part])).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(Math.abs(goal - target[part])).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(had + left).toBe(goal);
      });
    }
  });

  it('[FOOD-031] the headline says the same number as the calories under it', () => {
    for (let kcal = 0; kcal < 5600; kcal += 33.4) {
      const total = dayTotals([ate(kcal)]);
      const { left } = dayNumbers(total, TARGET).kcal;
      expect(number(dayHeadline(total, TARGET))).toBe(Math.abs(2800 - Math.round(kcal)));
      expect(number(dayHeadline(total, TARGET))).toBe(Math.abs(left ?? NaN));
    }
  });
});

/**
 * The rule only: the difference is a number, and the headline does not judge. Left for the task that draws Food day:
 * in the over state neither the headline nor the bars use the `recover` colour, in light and in dark, and the words
 * beside the bars do not judge either.
 */
describe('over the target', () => {
  it('[FOOD-037] 300 kcal over is said as a number', () => {
    expect(dayHeadline(dayTotals([ate(3100, 160, 400, 90)]), TARGET)).toBe('300 kcal over');
  });

  it('[FOOD-037] each macro over its target has its own difference', () => {
    expect(shown(dayTotals([ate(3100, 160, 400, 90)]), TARGET)).toEqual([
      [3100, 2800, -300],
      [160, 140, -20],
      [400, 371, -29],
      [90, 84, -6],
    ]);
  });

  it('[FOOD-037] each number stands by itself: over in calories, with protein left', () => {
    expect(shown(dayTotals([ate(3100, 100, 371, 84)]), TARGET)).toEqual([
      [3100, 2800, -300],
      [100, 140, 40],
      [371, 371, 0],
      [84, 84, 0],
    ]);
  });

  it.each([
    [2799, '1 kcal left'],
    [2800, '0 kcal left'],
    [2800.4, '0 kcal left'],
    [2801, '1 kcal over'],
    [4060, '1,260 kcal over'],
  ])('[FOOD-037] %s of 2,800 kcal reads "%s"', (kcal, text) => {
    expect(dayHeadline(dayTotals([ate(kcal)]), TARGET)).toBe(text);
  });

  it('[FOOD-037] the words do not get stronger as the number grows', () => {
    const wordsAt = (kcal: number) => dayHeadline(dayTotals([ate(kcal)]), TARGET).replace(/[\d,]+/, 'N');
    expect([2801, 3100, 5000, 20000].map(wordsAt)).toEqual(Array(4).fill('N kcal over'));
  });

  it('[FOOD-037] no word judges', () => {
    const said = dayHeadline(dayTotals([ate(3100)]), TARGET).toLowerCase();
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

/**
 * The rule only: one target, and one way to turn it into the four numbers. This does not show that the four places
 * use it. Left for the tasks that draw them: one saved FoodTarget, on a training day and with adjustKcal not 0, gives
 * the same four numbers on Today, on Food day, in Settings and in the coach. The question about training days in
 * docs/build/BLOCKED.md comes first.
 */
describe('one target, the same everywhere', () => {
  it('[FOOD-039] fat is 27% of the calories and carbs are the rest', () => {
    expect(targetNumbers(macroTargets(2800, 140))).toEqual(TARGET);
  });

  it('[FOOD-039] alone or beside what was eaten, the target is the same four numbers, for 500 made-up targets', () => {
    const next = madeUp(39);
    for (let i = 0; i < 500; i += 1) {
      const target = macroTargets(1200 + next(38000) / 10, 40 + next(200));
      const alone = targetNumbers(target);
      const day = dayNumbers(dayTotals([ate(next(4000), next(200), next(500), next(150))]), target);
      expect(PARTS.map((part) => day[part].target)).toEqual(PARTS.map((part) => alone[part]));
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
    expect(dayNumbers(dayTotals([ate(1340)]), null).kcal).toMatchObject({ eaten: 1340, target: null, left: null });
  });
});
