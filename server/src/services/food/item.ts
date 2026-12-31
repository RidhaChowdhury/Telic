import type { z } from 'zod';

import { FoodItem } from '../../../../src/contracts/entities/food';

/** What a row of either database holds about one food, for one serving. */
export interface Row {
  barcode: string | null;
  name: string;
  brand: string | null;
  serving_label: string;
  serving_g: number | null;
  kcal: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

/** A row of `foods`, the packaged list. */
export interface ListRow extends Row {
  id: string;
  source: string;
  kind: string;
  aka: string | null;
  confirmed: number;
  usual: number;
  popularity: number;
}

const shared = (row: Row) => ({
  name: row.name,
  brand: row.brand || null,
  servingLabel: row.serving_label,
  perServing: { kcal: row.kcal, proteinG: row.protein_g, carbsG: row.carbs_g, fatG: row.fat_g },
  barcode: row.barcode,
  gramsPerServing: row.serving_g,
});

/** Null for a row the phone would refuse, such as one with no name: one bad row must not lose a whole answer. */
const checked = (item: unknown): z.output<typeof FoodItem> | null => FoodItem.safeParse(item).data ?? null;

/** A filled check is for numbers that add up. One that does not has no mark (docs/specs/food.md, Loading rules). */
export const listed = (row: ListRow) =>
  checked({
    ...shared(row),
    key: row.id,
    source: row.source,
    kind: row.kind,
    ...(row.confirmed ? { mark: 'confirmed' } : {}),
    ...(row.aka
      ? {
          aka: row.aka
            .split(',')
            .slice(0, 12)
            .map((other) => other.trim().slice(0, 60)),
        }
      : {}),
    usual: row.usual,
    popularity: row.popularity,
  });

/** From Open Food Facts: never a filled check, and the key holds the code the food panel links to. */
export const open = (row: Row & { barcode: string }) =>
  checked({ ...shared(row), key: `off:${row.barcode}`, source: 'off', kind: 'brand' });
