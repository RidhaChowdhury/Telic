/** Made-up foods, and entries as they are logged. The shapes are FoodItem and FoodEntry in src/contracts/entities/food.ts. */
interface Numbers {
  kcal: number;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
}

/** The numbers are for one serving. A macro that is left out is one the source did not give. */
export const food = (name: string, servingLabel: string, gramsPerServing: number | null, per: Numbers) => ({
  key: `own:${name}`,
  name,
  brand: null,
  servingLabel,
  perServing: { kcal: per.kcal, proteinG: per.proteinG ?? null, carbsG: per.carbsG ?? null, fatG: per.fatG ?? null },
  barcode: null,
  gramsPerServing,
});

export const YOGURT = food('Greek yogurt', '1 cup', 226.67, { kcal: 170, proteinG: 23, carbsG: 9, fatG: 5 });
/** The most calories in a gram, so rounding to whole grams shows at once. */
export const OLIVE_OIL = food('Olive oil', '1 cup', 216, { kcal: 1909, proteinG: 0, carbsG: 0, fatG: 216 });
/** Hardly weighs anything, so rounding to whole grams loses a lot of it. */
export const POPCORN = food('Popcorn', '1 cup', 8, { kcal: 31, proteinG: 1, carbsG: 6.2, fatG: 0.4 });

let count = 0;
export const eaten = (item: ReturnType<typeof food>, quantity: number) => {
  count += 1;
  const at = '2026-12-30T18:00:00.000Z';
  return { id: `food-${count}`, day: '2026-12-30', at, meal: 'lunch' as const, item, quantity, source: 'search' as const };
};

/** One serving with these numbers. */
export const ate = (kcal: number, proteinG?: number | null, carbsG?: number | null, fatG?: number | null) =>
  eaten(food('Lunch', '1 serving', null, { kcal, proteinG, carbsG, fatG }), 1);

/** The same made-up numbers on every run, each from 0 up to `top`. */
export const madeUp = (seed: number) => {
  let x = seed;
  return (top: number) => {
    x = (x * 48271) % 2147483647;
    return x % (top + 1);
  };
};
