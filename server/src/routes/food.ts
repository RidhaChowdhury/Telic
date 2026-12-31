import type { D1Database } from '../d1';
import { json, refuse } from '../http';
import type { Call, Env } from '../router';
import { inList, inOpenFoodFacts } from '../services/food/barcode';
import { searchList, SHOWN } from '../services/food/search';
import { before, WAIT_MS } from '../services/food/wait';

/** OFF_DB is our copy of Open Food Facts. A server without it answers from the packaged list alone. */
type FoodEnv = Env & { OFF_DB?: D1Database };

/**
 * Nothing about a failure is logged here: what was typed, or scanned, is what somebody eats, and a database's own error
 * can quote it.
 */
const unreached = () => refuse('upstream', 'A food source did not answer well');

export async function searchFoods({ env, query }: Call<'GET /v1/foods/search'>): Promise<Response> {
  try {
    const found = searchList(env.DB, query.q, query.limit ?? SHOWN);
    return json({ items: await before(AbortSignal.timeout(WAIT_MS), found) });
  } catch {
    return unreached();
  }
}

/**
 * The packaged list, then Open Food Facts. A person's own foods come first and are on the phone. A list that cannot be
 * read is not skipped: its answer would have won.
 */
export async function lookUpBarcode({ env, params }: Call<'GET /v1/foods/barcode/{code}'>): Promise<Response> {
  const { OFF_DB } = env as FoodEnv;
  const deadline = AbortSignal.timeout(WAIT_MS);
  try {
    const item =
      (await before(deadline, inList(env.DB, params.code))) ??
      (OFF_DB ? await before(deadline, inOpenFoodFacts(OFF_DB, params.code)) : null);
    return item ? json({ item }) : refuse('not_found', 'No food has this code');
  } catch {
    return unreached();
  }
}
