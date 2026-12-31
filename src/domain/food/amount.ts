import type { FoodItem } from '../log';

/** How much of a food: in its own unit, in grams or in ounces. `quantity` is what is stored, and it is never rounded. */

export const G_PER_OZ = 28.3495;
/** The most servings one entry can hold (FoodEntry in the contract). */
const MOST_SERVINGS = 1000;

/** 'serving' is the food's own unit, such as a cup. Its name is in `servingLabel`. */
export type FoodUnit = 'serving' | 'g' | 'oz';

export interface FoodAmount {
  /** The number on screen, in `unit`. */
  readonly value: number;
  readonly unit: FoodUnit;
  readonly quantity: number;
}

type Weighed = Pick<FoodItem, 'perServing'> & { readonly gramsPerServing?: number | null };

/** A number that was typed keeps this many decimals. One that was worked out shows `round`. */
const DECIMALS: Record<FoodUnit, { typed: number; round: number }> = {
  serving: { typed: 3, round: 2 },
  g: { typed: 2, round: 1 },
  oz: { typed: 2, round: 1 },
};

/** How many of a unit are in one serving. Null when nobody weighed a serving. */
function perServing(item: Weighed, unit: FoodUnit): number | null {
  if (unit === 'serving') return 1;
  if (!item.gramsPerServing) return null;
  return unit === 'g' ? item.gramsPerServing : item.gramsPerServing / G_PER_OZ;
}

function shown(n: number, unit: FoodUnit): number {
  const { typed, round } = DECIMALS[unit];
  const asTyped = Number(n.toFixed(typed));
  return Math.abs(n - asTyped) < 1e-6 ? asTyped : Number(n.toFixed(round));
}

export const foodUnits = (item: Weighed): readonly FoodUnit[] =>
  (['serving', 'g', 'oz'] as const).filter((unit) => perServing(item, unit) !== null);

/** A number typed or picked in one of the food's units. Over the most an entry can hold, it becomes the most. */
export function setAmount(item: Weighed, value: number, unit: FoodUnit): FoodAmount {
  const per = perServing(item, unit);
  // Nobody knows how many servings that is, so nothing is counted.
  if (per === null || !(value > 0)) return { value: 0, unit: per === null ? 'serving' : unit, quantity: 0 };
  const quantity = value / per;
  if (quantity > MOST_SERVINGS) return { value: shown(MOST_SERVINGS * per, unit), unit, quantity: MOST_SERVINGS };
  return { value, unit, quantity };
}

/** The same amount in another unit. What is stored does not move, however often it is switched. */
export function switchUnit(item: Weighed, amount: FoodAmount, unit: FoodUnit): FoodAmount {
  const per = perServing(item, unit);
  if (per === null || unit === amount.unit) return amount;
  return { value: shown(amount.quantity * per, unit), unit, quantity: amount.quantity };
}
