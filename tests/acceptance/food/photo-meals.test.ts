/**
 * FOOD-022 itself needs 40 weighed meals, their photos and the real model: docs/build/PHONE_CHECKS.md. What is proven here is
 * the rule that then says yes or no, with invented meals. It lives beside the run that uses it:
 *
 * server/evals/photo/judge.ts
 *   judgeMeals(meals)   whether photo logging may be on. `passes` is the word that counts
 */
type Group = 'plain' | 'mixed' | 'bowl' | 'snack' | 'cuisine';
interface Meal {
  readonly group: Group;
  /** Weighed, and worked out from the food table. */
  readonly trueKcal: number;
  readonly kcal: number;
  readonly low: number;
  readonly high: number;
}
interface Judge {
  judgeMeals(meals: readonly Meal[]): { readonly passes: boolean };
}
const passes = (meals: readonly Meal[]) =>
  jest.requireActual<Judge>('../../../server/evals/photo/judge').judgeMeals(meals).passes;

const GROUPS: readonly Group[] = ['plain', 'mixed', 'bowl', 'snack', 'cuisine'];
/** A meal of 1,000 kcal, and an estimate that is off by so many hundredths, over or under it. */
const off = (group: Group, hundredths: number, inside = true): Meal => {
  const kcal = 1000 + hundredths * 10;
  return { group, trueKcal: 1000, kcal, low: inside ? 990 : 1001, high: Math.max(kcal, 1010) + 1 };
};
/** 8 meals of each group, all off by as much. */
const meals = (hundredths: number, forGroup: Partial<Record<Group, number>> = {}) =>
  GROUPS.flatMap((group) => Array.from({ length: 8 }, () => off(group, forGroup[group] ?? hundredths)));

describe('40 weighed meals', () => {
  it('[FOOD-022] pass when they are off by 34% on average, and every range holds the true value', () => {
    expect(passes(meals(34))).toBe(true);
  });

  it('[FOOD-022] do not pass when they are off by 36% on average', () => {
    expect(passes(meals(36))).toBe(false);
  });

  it('[FOOD-022] do not pass when half are 40% too high and half 40% too low: errors do not cancel out', () => {
    expect(passes(meals(40).map((meal, i) => (i % 2 ? { ...off(meal.group, -40), low: 600 } : meal)))).toBe(false);
  });

  it('[FOOD-022] pass when the true value is inside the range of 32, and not of 31', () => {
    const outside = (count: number) => meals(10).map((meal, i) => (i < count ? off(meal.group, 10, false) : meal));
    expect(passes(outside(8))).toBe(true);
    expect(passes(outside(9))).toBe(false);
  });

  it.each(GROUPS)('[FOOD-022] pass with "%s" off by 44%, and not by 46%, however good the others are', (group) => {
    expect(passes(meals(5, { [group]: 44 }))).toBe(true);
    expect(passes(meals(5, { [group]: 46 }))).toBe(false);
  });

  it('[FOOD-022] count each meal the same: a large one does not hide a small one', () => {
    // Off by 100 of 200 kcal on every small meal, 50%, and by nothing on the large ones: 44% on average.
    const small = (group: Group): Meal => ({ group, trueKcal: 200, kcal: 300, low: 150, high: 350 });
    const large = (group: Group): Meal => ({ group, trueKcal: 5000, kcal: 5000, low: 4000, high: 6000 });
    expect(passes(GROUPS.flatMap((group) => Array.from({ length: 8 }, (_, i) => (i < 7 ? small(group) : large(group)))))).toBe(
      false,
    );
  });

  it('[FOOD-022] do not pass when there are fewer of them, or a group is missing', () => {
    expect(passes([])).toBe(false);
    expect(passes(meals(5).slice(0, 39))).toBe(false);
    expect(passes(meals(5).map((meal) => (meal.group === 'cuisine' ? { ...meal, group: 'plain' as const } : meal)))).toBe(false);
  });
});
