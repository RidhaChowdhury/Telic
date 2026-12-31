import { DEFAULT_LIFTING, nearestLoadable } from '@/domain/lifting';
import type { WeightUnit } from '@/domain/log';

/**
 * nearestLoadable(weight, equipment, rack, unit), in the person's unit. The examples are from docs/specs/gyms.md, section
 * "Weight rounding", for somebody who has not set up a place.
 */
const RACK = {
  bar: { lb: 45, kg: 20 },
  plates: { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] },
};
const nearest = (weight: number, equipment: string, unit: WeightUnit = 'lb', rack = RACK) =>
  nearestLoadable(weight, equipment, { ...DEFAULT_LIFTING, ...rack }, unit);

describe('a weight the equipment cannot load becomes the nearest one it can', () => {
  it.each([
    ['a tie goes lighter', 207.5, 'barbell', 'lb', 205],
    ['up when that is nearer', 209, 'barbell', 'lb', 210],
    ['one that loads stays', 205, 'barbell', 'lb', 205],
    ['never under the empty bar', 30, 'barbell', 'lb', 45],
    ['zero is the empty bar', 0, 'barbell', 'lb', 45],
    ['a bar in kilograms', 93.4, 'barbell', 'kg', 92.5],
    ['a tie in kilograms goes lighter', 101.25, 'barbell', 'kg', 100],
    ['a belt', 36, 'pull_up_bar', 'lb', 35],
    ['nothing on the belt', 0, 'pull_up_bar', 'lb', 0],
    ['dumbbells', 67, 'dumbbell', 'lb', 65],
    ['dumbbells in kilograms', 21, 'dumbbell', 'kg', 20],
    ['a pin stack', 164, 'cable', 'lb', 160],
    ['a tie on a pin stack goes lighter', 165, 'cable', 'lb', 160],
    ['a pin stack has at least one plate', 3, 'cable', 'lb', 10],
    ['a pin stack in kilograms', 33, 'cable', 'kg', 35],
  ] as const)('[LIFT-016] %s: %d on a %s in %s is %d', (_, weight, equipment, unit, to) => {
    expect(nearest(weight, equipment, unit)).toBe(to);
  });

  it('[LIFT-016] only the plates that are there count', () => {
    const noSmall = { ...RACK, plates: { ...RACK.plates, lb: [45, 35, 25, 10, 5] } };
    expect(nearest(209, 'barbell', 'lb', noSmall)).toBe(205);
    expect(nearest(209, 'barbell', 'lb', { ...RACK, plates: { ...RACK.plates, lb: [] } })).toBe(45);
  });

  it('[LIFT-016] what it gives can always be loaded', () => {
    for (let w = 0; w <= 400; w += 0.5) {
      const to = nearest(w, 'barbell');
      expect(nearest(to, 'barbell')).toBe(to);
      expect((to - 45) % 5).toBe(0);
    }
  });
});
