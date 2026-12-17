import type { FoodItem, Nutrients } from '@/domain/log';

/**
 * Food database: Open Food Facts (free, open data, no key). Barcode lookups
 * use the v2 product API; text search uses the v1 full-text search, which is
 * the only one of OFF's APIs that matches on words (v2 search filters only).
 *
 * OFF asks apps to send a descriptive User-Agent. Keep it generic: no
 * personal contact details in client requests.
 *
 * Swap point: docs/PRD.md lists the food database as an open question
 * (OFF vs USDA FoodData Central vs a paid API). Everything else in the app
 * talks to `searchFoods` and `lookupBarcode` only.
 */

const BASE = 'https://world.openfoodfacts.org';
const HEADERS = { 'User-Agent': 'Telic/0.1 (iOS)' } as const;
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments';

interface OffNutriments {
  readonly 'energy-kcal_serving'?: number;
  readonly 'energy-kcal_100g'?: number;
  readonly proteins_serving?: number;
  readonly proteins_100g?: number;
  readonly carbohydrates_serving?: number;
  readonly carbohydrates_100g?: number;
  readonly fat_serving?: number;
  readonly fat_100g?: number;
}

export interface OffProduct {
  readonly code?: string;
  readonly product_name?: string;
  readonly brands?: string;
  readonly serving_size?: string;
  /** Grams in one serving, when OFF knows it. */
  readonly serving_quantity?: number | string;
  readonly nutriments?: OffNutriments;
}

const num = (x: unknown): number | null => {
  const n = typeof x === 'string' ? Number(x) : x;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

const round1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

/**
 * OFF product -> FoodItem. Prefers per-serving values; falls back to scaling
 * per-100 g by the serving weight, then to a 100 g serving. Products with no
 * calorie figure at all are dropped (they cannot be logged meaningfully).
 */
export function fromOff(p: OffProduct): FoodItem | null {
  const n = p.nutriments ?? {};
  const name = p.product_name?.trim();
  if (!name) return null;
  const grams = num(p.serving_quantity);
  const per100 = num(n['energy-kcal_100g']);
  const perServing = num(n['energy-kcal_serving']);

  let factor: number | null = null; // multiply per-100g values by this
  let servingLabel: string;
  let kcal: number;
  if (perServing !== null) {
    kcal = perServing;
    servingLabel = p.serving_size?.trim() || '1 serving';
  } else if (per100 !== null && grams !== null && grams > 0) {
    factor = grams / 100;
    kcal = per100 * factor;
    servingLabel = p.serving_size?.trim() || `${Math.round(grams)} g`;
  } else if (per100 !== null) {
    factor = 1;
    kcal = per100;
    servingLabel = '100 g';
  } else {
    return null;
  }

  const macro = (serving: number | undefined, hundred: number | undefined): number | null => {
    const s = num(serving);
    if (s !== null && factor === null) return s;
    const h = num(hundred);
    if (h !== null) return h * (factor ?? (grams ? grams / 100 : 1));
    return s;
  };

  const perServingNutrients: Nutrients = {
    kcal: Math.round(kcal),
    proteinG: round1(macro(n.proteins_serving, n.proteins_100g)),
    carbsG: round1(macro(n.carbohydrates_serving, n.carbohydrates_100g)),
    fatG: round1(macro(n.fat_serving, n.fat_100g)),
  };
  const brand = p.brands?.split(',')[0]?.trim() || null;
  return {
    key: p.code ? `off:${p.code}` : `off:${name}`,
    name,
    brand,
    servingLabel,
    perServing: perServingNutrients,
    barcode: p.code ?? null,
  };
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS, signal });
  if (!res.ok) throw new Error(`Food database returned ${res.status}`);
  return res.json();
}

export async function searchFoods(query: string, signal?: AbortSignal): Promise<FoodItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&fields=${FIELDS}`;
  const body = (await getJson(url, signal)) as { products?: OffProduct[] };
  return (body.products ?? []).map(fromOff).filter((x): x is FoodItem => x !== null);
}

/** Null when the barcode is not in the database. */
export async function lookupBarcode(code: string, signal?: AbortSignal): Promise<FoodItem | null> {
  const clean = code.replace(/\D/g, '');
  if (!clean) return null;
  const body = (await getJson(`${BASE}/api/v2/product/${clean}.json?fields=${FIELDS}`, signal)) as {
    status?: number;
    product?: OffProduct;
  };
  if (body.status !== 1 || !body.product) return null;
  return fromOff({ ...body.product, code: body.product.code ?? clean });
}

/** A food typed in by hand: name and calories, macros optional. */
export function quickItem(name: string, kcal: number, proteinG: number | null): FoodItem {
  const label = name.trim() || 'Quick add';
  return {
    key: `quick:${label.toLowerCase()}:${Math.round(kcal)}`,
    name: label,
    brand: null,
    servingLabel: '1 serving',
    perServing: { kcal: Math.round(kcal), proteinG, carbsG: null, fatG: null },
    barcode: null,
  };
}
