import { join } from 'node:path';

import { ApiError } from '@/contracts/api/errors';
import { FoodFound, FoodHits } from '@/contracts/api/payloads';

import worker from '../../../server/src/index';
import { emptyD1, type TestD1 } from '../data/d1';
import { ask, type Answer } from '../data/server';

/**
 * The server with its two places for food, called the way a phone calls it.
 *
 * - The packaged list is the table `foods`, from USDA and chains, in the main database.
 * - Open Food Facts has a database of its own, bound as OFF_DB, made by `server/migrations-off`.
 *
 * Whether the server reads its own copy of Open Food Facts, or asks Open Food Facts itself and keeps the answer there,
 * is not for these tests to say. So a product it knows is in both places, and when it is slow or down, both are.
 * No request leaves the machine: the only outside address that answers is a made-up Open Food Facts.
 */
const server = worker as unknown as { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };

/** A made-up barcode with a right check digit. UPC-A, 12 digits, from 11. EAN-13 from 12. */
export function barcode(digits: string) {
  const sum = [...digits].reverse().reduce((total, d, i) => total + Number(d) * (i % 2 ? 1 : 3), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
}

export interface Product {
  readonly barcode: string | null;
  readonly name: string;
  readonly brand: string | null;
  readonly serving: string;
  /** Grams in a serving, or null when nobody weighed it. */
  readonly grams: number | null;
  /** For one serving. Null = the source does not say. */
  readonly kcal: number;
  readonly protein: number | null;
  readonly carbs: number | null;
  readonly fat: number | null;
}

/** A row of the packaged list. `id` is the food's key, as in FoodItem: "fdc:<id>" or "menu:<dish>". */
export interface Packaged extends Product {
  readonly id: string;
  readonly source?: 'usda' | 'maker' | 'chain';
  readonly kind?: 'brand' | 'dish';
  readonly aka?: string;
  /** False when its calories and macros do not agree. */
  readonly confirmed?: boolean;
}

/** What the answer must say about a product, in the names of the contract. */
export const nutritionOf = (p: Product) => ({
  name: p.name,
  brand: p.brand,
  servingLabel: p.serving,
  perServing: { kcal: p.kcal, proteinG: p.protein, carbsG: p.carbs, fatG: p.fat },
});

/** Something the server asks for food. It answers at once, after a while, never, or with a failure. */
class Source {
  /** The server has asked it something. */
  asked = false;
  private wakesAt: number | null = null;
  private state: 'well' | 'silent' | 'down' | { readonly after: number } = 'well';

  answersWell() {
    this.state = 'well';
  }
  neverAnswers() {
    this.state = 'silent';
  }
  isDown() {
    this.state = 'down';
  }
  /** Counted from the first question, so asking it twice does not take twice as long. */
  answersAfter(ms: number) {
    this.state = { after: ms };
  }

  async reach(signal?: AbortSignal | null) {
    this.asked = true;
    if (this.state === 'well') return;
    if (this.state === 'down') throw new TypeError('This source is down');
    const { state } = this;
    await new Promise<void>((resolve, reject) => {
      const stop = () => reject((signal?.reason as Error | undefined) ?? new Error('Aborted'));
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop);
      if (state === 'silent') return;
      this.wakesAt ??= Date.now() + state.after;
      setTimeout(resolve, Math.max(0, this.wakesAt - Date.now()));
    });
  }
}

type Statement = ReturnType<TestD1['prepare']>;

/** A database whose questions about food go through a source. The rest, such as whose token it is, is answered at once. */
function through(db: TestD1, source: Source, about: RegExp) {
  const wrap = (inner: Statement, food: boolean) => {
    const first = async () => {
      if (food) await source.reach();
    };
    return {
      inner,
      food,
      bind: (...values: unknown[]) => wrap(inner.bind(...values), food),
      all: async () => (await first(), inner.all()),
      run: async () => (await first(), inner.run()),
      raw: async (options?: { columnNames?: boolean }) => (await first(), inner.raw(options)),
      first: async (column?: string) => (await first(), inner.first(column)),
    };
  };
  type Wrapped = ReturnType<typeof wrap>;
  const database = {
    prepare: (sql: string) => wrap(db.prepare(sql), about.test(sql)),
    batch: async (list: readonly Wrapped[]) => {
      if (list.some((s) => s.food)) await source.reach();
      return db.batch(list.map((s) => s.inner));
    },
    exec: (sql: string) => db.exec(sql),
    withSession: () => database,
  };
  return database;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Open Food Facts keeps every code of 9 to 12 digits as 13, and answers whichever way it is asked. */
const as13 = (code: string) => code.replace(/^0+/, '').padStart(13, '0');

/** A product in the shape of its read API: numbers for 100 g, and for a serving where it knows one. */
export function openFoodFactsShape(p: Product) {
  const per = (name: string, value: number | null) =>
    value === null ? {} : { [`${name}_serving`]: value, ...(p.grams ? { [`${name}_100g`]: (value * 100) / p.grams } : {}) };
  return {
    product_name: p.name,
    brands: p.brand ?? '',
    serving_size: p.serving,
    ...(p.grams ? { serving_quantity: p.grams, serving_quantity_unit: 'g' } : {}),
    nutriments: {
      ...per('energy-kcal', p.kcal),
      ...per('energy', p.kcal * 4.184),
      energy_unit: 'kJ',
      ...per('proteins', p.protein),
      ...per('carbohydrates', p.carbs),
      ...per('fat', p.fat),
    },
  };
}

export type FoodServer = Awaited<ReturnType<typeof foodServer>>;

/** Undo with `jest.restoreAllMocks()`. */
export async function foodServer({ withOpenFoodFacts = true, db = emptyD1() } = {}) {
  const offDb = emptyD1(join(__dirname, '../../../server/migrations-off'));
  const packagedList = new Source();
  const openFoodFacts = new Source();
  const products = new Map<string, unknown>();
  /** Every request that left the server for the outside. */
  const outside: { url: string; sent: string }[] = [];
  let unknownIs: 200 | 404 = 404;

  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input as Request, init);
    const url = new URL(request.url);
    outside.push({
      url: request.url,
      sent: `${request.url} ${JSON.stringify([...request.headers])} ${await request.clone().text()}`,
    });
    const [, version, code] = /^\/api\/v([\d.]+)\/product\/(\d+)(?:\.json)?$/.exec(url.pathname) ?? [];
    if (!/(^|\.)openfoodfacts\.org$/.test(url.hostname) || !version || !code)
      throw new Error(`These tests answer only for a product of Open Food Facts, not for ${request.url}`);
    if (Number(version) >= 3.5)
      throw new Error('This made-up Open Food Facts speaks versions 2 to 3.4. From 3.5 on nutrition has another shape');
    await openFoodFacts.reach(init?.signal ?? request.signal);
    const product = products.get(as13(code));
    if (version.startsWith('3'))
      return product
        ? json({ code: as13(code), product, status: 'success', result: { id: 'product_found' }, errors: [], warnings: [] })
        : json({ code: as13(code), status: 'failure', result: { id: 'product_not_found' }, errors: [], warnings: [] }, unknownIs);
    return product
      ? json({ code: as13(code), product, status: 1, status_verbose: 'product found' })
      : json({ code: as13(code), status: 0, status_verbose: 'product not found' }, unknownIs);
  });

  const made = await ask(db, 'POST', '/v1/devices', { adult: true });
  const { token } = made.body as { token: string };

  const env = {
    DB: through(db, packagedList, /\bfoods(_fts)?\b/i),
    ...(withOpenFoodFacts ? { OFF_DB: through(offDb, openFoodFacts, /./) } : {}),
    RATE_LIMITS: { limit: async () => ({ success: true }) },
  };

  /** Asks as this phone, which never signed in and said yes to nothing. `as` null: no token. */
  const get = async (path: string, as: string | null = token): Promise<Answer> => {
    const later: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void later.push(p), passThroughOnException: () => {} };
    const headers: Record<string, string> = { 'X-Telic-App': '1.0.0 (1)', ...(as ? { Authorization: `Bearer ${as}` } : {}) };
    const res = await server.fetch(new Request(`https://telic.test${path}`, { headers }), env, ctx);
    const body = (await res.json()) as unknown;
    await Promise.allSettled(later);
    return { status: res.status, body };
  };

  return {
    db,
    offDb,
    token,
    packagedList,
    openFoodFacts,
    outside,
    get,
    lookUp: (code: string) => get(`/v1/foods/barcode/${code}`),
    search: (typed: string, limit?: number) =>
      get(`/v1/foods/search?q=${encodeURIComponent(typed)}${limit ? `&limit=${limit}` : ''}`),

    listHolds(...foods: Packaged[]) {
      for (const f of foods)
        db.rows(
          `INSERT INTO foods (id, source, kind, name, brand, aka, barcode, serving_label, serving_g, kcal, protein_g, carbs_g, fat_g, confirmed, checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-01')`,
          ...[f.id, f.source ?? 'usda', f.kind ?? 'brand', f.name, f.brand, f.aka ?? null, f.barcode, f.serving, f.grams],
          ...[f.kcal, f.protein, f.carbs, f.fat, f.confirmed ?? true],
        );
    },

    /** In our own copy and at Open Food Facts itself. */
    openFoodFactsHolds(p: Product) {
      if (!p.barcode) throw new Error('Open Food Facts knows a product by its barcode');
      this.onlyTheirSiteHolds(p.barcode, openFoodFactsShape(p));
      offDb.rows(
        `INSERT INTO products (barcode, name, brand, serving_label, serving_g, kcal, protein_g, carbs_g, fat_g, confirmed, checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '2026-12-01')`,
        ...[as13(p.barcode), p.name, p.brand, p.serving, p.grams, p.kcal, p.protein, p.carbs, p.fat],
      );
    },

    /** At Open Food Facts itself, and not in our copy. */
    onlyTheirSiteHolds(code: string, product: object) {
      products.set(as13(code), { code: as13(code), ...product });
    },

    /** Its site has said "no such product" both ways: as a 404, and as a 200 with status 0. */
    theirSiteSaysUnknownWith(status: 200 | 404) {
      unknownIs = status;
    },
  };
}

/** The food in an answer, checked against the contract. */
export function found(answer: Answer) {
  if (answer.status !== 200) throw new Error(`Expected a food, got ${answer.status}: ${JSON.stringify(answer.body)}`);
  return FoodFound.parse(answer.body).item;
}

/** The foods in an answer to a search, checked against the contract. */
export function hits(answer: Answer) {
  if (answer.status !== 200) throw new Error(`Expected foods, got ${answer.status}: ${JSON.stringify(answer.body)}`);
  return FoodHits.parse(answer.body).items;
}

/** A refusal as "404 not_found", checked against the contract. */
export function refusal(answer: Answer) {
  if (answer.status < 400) throw new Error(`Expected a refusal, got ${answer.status}: ${JSON.stringify(answer.body)}`);
  return `${answer.status} ${ApiError.parse(answer.body).error}`;
}
