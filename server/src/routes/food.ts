import type { EndpointKey } from '../../../src/contracts/api/endpoints';
import type { D1Database } from '../d1';
import { json, refuse } from '../http';
import type { Call, Env } from '../router';
import { inList, inOpenFoodFacts } from '../services/food/barcode';
import { searchList, SHOWN } from '../services/food/search';
import { before, WAIT_MS } from '../services/food/wait';

/** OFF_DB is our copy of Open Food Facts. A server without it answers from the packaged list alone. */
type FoodEnv = Env & { OFF_DB?: D1Database };

/**
 * The answer when a source fails or is too late, and one line that says so. The line holds the route as the contract
 * writes it, the source, the error's name and the request id. Never its message or the address: what was typed, or
 * scanned, is what somebody eats, and a database's own error can quote it.
 */
async function unreached(route: EndpointKey, source: 'list' | 'off', e: unknown): Promise<Response> {
  const failed = refuse('upstream', 'A food source did not answer well');
  const { requestId } = (await failed.clone().json()) as { requestId: string };
  console.error(JSON.stringify({ route, source, error: e instanceof Error ? e.name : 'unknown', requestId }));
  return failed;
}

export async function searchFoods({ env, query }: Call<'GET /v1/foods/search'>): Promise<Response> {
  try {
    const found = searchList(env.DB, query.q, query.limit ?? SHOWN);
    return json({ items: await before(AbortSignal.timeout(WAIT_MS), found) });
  } catch (e) {
    return unreached('GET /v1/foods/search', 'list', e);
  }
}

/**
 * The packaged list, then Open Food Facts. A person's own foods come first and are on the phone. A list that cannot be
 * read is not skipped: its answer would have won.
 */
export async function lookUpBarcode({ env, params }: Call<'GET /v1/foods/barcode/{code}'>): Promise<Response> {
  const { OFF_DB } = env as FoodEnv;
  const deadline = AbortSignal.timeout(WAIT_MS);
  let source: 'list' | 'off' = 'list';
  try {
    let item = await before(deadline, inList(env.DB, params.code));
    if (!item && OFF_DB) {
      source = 'off';
      item = await before(deadline, inOpenFoodFacts(OFF_DB, params.code));
    }
    return item ? json({ item }) : refuse('not_found', 'No food has this code');
  } catch (e) {
    return unreached('GET /v1/foods/barcode/{code}', source, e);
  }
}
