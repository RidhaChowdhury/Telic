import type { z } from 'zod';

import { ENDPOINTS } from '@/contracts/api/endpoints';
import type { FoodEntry, FoodItem, OwnFood } from '@/contracts/entities/food';

/**
 * Finding food on a phone, without its screens. From the app it uses two functions of `@/state/food`, the only thing a
 * screen talks to:
 *
 * - `foodSearch({ plain, own, entries })` is one open search. `type(text)` is called for each change of the field.
 *   `shown()` is what the screen draws at that moment. `plain` are the plain foods that ship with the app, `own` the
 *   foods and meals the person saved, `entries` what they logged. `own` and `entries` are asked for each time, because
 *   they grow while the search is open.
 * - `lookUpBarcode(code, { own, entries })` is what the scanner asks.
 *
 * Both may hold more than is written here, such as a way to hear that something changed. The app reaches the server with
 * its own code and the `fetch` of the phone. What answers is a made-up server that keeps to src/contracts/api.
 */
export type Food = z.infer<typeof FoodItem>;
export type Entry = z.infer<typeof FoodEntry>;
export type Own = z.infer<typeof OwnFood>;

interface Row {
  readonly item: Food;
  /** Servings, as a FoodEntry keeps them. */
  readonly quantity: number;
}
export interface Shown {
  /** What stands in the field. */
  readonly typed: string;
  readonly rows: readonly Row[];
  /** The one line about the connection, or null. */
  readonly line: string | null;
}
interface Mine {
  readonly own: () => readonly Own[];
  readonly entries: () => readonly Entry[];
}
interface FoodState {
  foodSearch(from: Mine & { readonly plain: readonly Food[] }): { type(text: string): void; shown(): Shown };
  /** No item and no line: nobody knows the code. No item and a line: not everybody could be asked. */
  lookUpBarcode(code: string, from: Mine): Promise<{ readonly item: Food | null; readonly line: string | null }>;
}

/** The words drawn on Food-Offline. */
export const OFFLINE_LINE = 'Offline. Brands and restaurants need a connection.';
/** Its words are not drawn, so only what it has to say is asked for: it is one line, and brands could not be reached. */
export function expectBrandsNotReached(line: string | null) {
  expect(line).toMatch(/brands/i);
  expect(line).toMatch(/reach/i);
  expect(line).not.toMatch(/offline|\n/i);
}

// ---------- made-up foods ----------
export const NOW = '2026-12-30T18:00:00.000Z';

type More = Partial<Food> & { readonly kcal?: number };
export function food(key: string, name: string, more: More = {}): Food {
  const { kcal = 100, ...rest } = more;
  const perServing = { kcal, proteinG: 5, carbsG: 10, fatG: 4 };
  return { key, name, brand: null, servingLabel: '1 serving', perServing, barcode: null, ...rest };
}
const plain = (id: number, name: string, more: More = {}) =>
  food(`fdc:${id}`, name, { kind: 'basic', source: 'usda', mark: 'confirmed', servingLabel: '1 cup', ...more });
export const PLAIN = [
  plain(1, 'Egg, large', { servingLabel: '1 egg', usual: 2 }),
  plain(2, 'Green beans, cooked'),
  plain(3, 'Green peas, cooked'),
  plain(4, 'Green tea, unsweetened'),
  plain(5, 'Greek yogurt, nonfat, plain'),
  plain(6, 'Protein bar, plain', { servingLabel: '1 bar' }),
  plain(7, 'White rice, cooked'),
];
export const brand = (id: string, name: string, more: More = {}) =>
  food(`fdc:${id}`, name, { brand: 'Harbor Mill', kind: 'brand', source: 'maker', mark: 'confirmed', ...more });

export const typedByHand = (id: string, name: string, more: More = {}): Own => ({
  id,
  kind: 'food',
  item: food(`own:${id}`, name, { mark: 'yours', ...more }),
});
let count = 0;
export function logged(item: Food, at: string, quantity = 1): Entry {
  count += 1;
  return { id: `entry-${count}`, day: at.slice(0, 10), at, meal: 'lunch', item, quantity, source: 'search' };
}

// ---------- the server ----------
const SERVER = 'https://telic.test';
const TOKEN = 'a'.repeat(64);
type State = 'well' | 'silent' | { readonly after: number } | { readonly status: number; readonly error: string };

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refusal = (status: number, error: string) => json({ error, message: 'Made up', requestId: 'r1' }, status);

export class FoodSource {
  offline = false;
  /** What a search for exactly these words finds. */
  readonly finds = new Map<string, readonly Food[]>();
  /** What a barcode is. */
  readonly knows = new Map<string, Food>();
  /** Every address of ours that was asked about food. */
  readonly asked: string[] = [];
  /** Every other address in the world that was asked for anything. */
  readonly elsewhere: string[] = [];
  private state: State = 'well';

  /** Each of these counts for the questions that come after it. */
  answersWell() {
    this.state = 'well';
  }
  neverAnswers() {
    this.state = 'silent';
  }
  answersAfter(ms: number) {
    this.state = { after: ms };
  }
  /** Brands could not be reached by the server itself, or the server is broken. */
  fails(status: number, error: string) {
    this.state = { status, error };
  }

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (this.offline) throw new TypeError('Network request failed');
    if (url.origin !== SERVER) {
      this.elsewhere.push(request.url);
      throw new TypeError('Network request failed');
    }
    if (request.method === 'POST' && url.pathname === '/v1/devices') return json({ token: TOKEN }, 201);
    if (!url.pathname.startsWith('/v1/foods/')) return refusal(404, 'not_found');
    this.asked.push(decodeURIComponent(url.pathname + url.search));
    if (request.headers.get('Authorization') !== `Bearer ${TOKEN}`) return refusal(401, 'unauthorized');
    const { state } = this;
    if (typeof state === 'object' && 'status' in state) return refusal(state.status, state.error);
    if (state !== 'well') await this.pause(state === 'silent' ? null : state.after, request.signal);
    return this.answer(url);
  };

  private answer(url: URL) {
    if (url.pathname === '/v1/foods/search') {
      const query = ENDPOINTS['GET /v1/foods/search'].query.safeParse(Object.fromEntries(url.searchParams));
      if (!query.success) return refusal(400, 'bad_request');
      const found = this.finds.get(query.data.q.trim().toLowerCase()) ?? [];
      return json({ items: found.slice(0, query.data.limit ?? 20) });
    }
    const item = this.knows.get(url.pathname.replace('/v1/foods/barcode/', ''));
    return item ? json({ item }) : refusal(404, 'not_found');
  }

  private pause(ms: number | null, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      const stop = () => reject(signal.reason as Error);
      if (signal.aborted) return stop();
      signal.addEventListener('abort', stop);
      if (ms !== null) setTimeout(resolve, ms);
    });
  }
}

// ---------- the phone ----------
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Lets this much of the test's clock go by. */
export async function wait(ms: number) {
  for (let gone = 0; gone < ms; gone += 50) {
    for (let i = 0; i < 5; i += 1) await breathe();
    await jest.advanceTimersByTimeAsync(Math.min(50, ms - gone));
  }
  for (let i = 0; i < 5; i += 1) await breathe();
}

/** AsyncStorage of a phone that never used the server. */
function emptyStorage() {
  const files = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => files.get(key) ?? null,
    setItem: async (key: string, value: string) => void files.set(key, value),
    removeItem: async (key: string) => void files.delete(key),
  };
  return { __esModule: true, default: storage, ...storage };
}
function emptyKeychain() {
  const secrets = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => secrets.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void secrets.set(key, value),
    deleteItemAsync: async (key: string) => void secrets.delete(key),
  };
}

/** The app, loaded anew. Its hooks may share a file with these functions, so what only runs on an iPhone stands in. */
function loadApp(): FoodState {
  process.env.EXPO_PUBLIC_API_URL = SERVER;
  jest.resetModules();
  const [storage, keychain] = [emptyStorage(), emptyKeychain()];
  jest.doMock('react-native', () => ({
    Platform: { OS: 'ios' },
    AppState: { addEventListener: () => ({ remove: () => undefined }) },
  }));
  jest.doMock('@react-native-async-storage/async-storage', () => storage);
  jest.doMock('expo-secure-store', () => keychain);
  jest.doMock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
  jest.doMock('@/state/LogContext', () => ({ useLog: jest.fn() }));
  jest.doMock('@/state/HealthContext', () => ({ useHealth: jest.fn() }));
  return jest.requireActual<typeof import('@/state/food')>('@/state/food');
}

/** A phone at 18:00 on December 30, 2026, with signal. `mine` is what the person has. It may be changed at any time. */
export function foodPhone() {
  jest.useFakeTimers({
    now: new Date(NOW),
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  // Node's own AbortSignal.timeout does not follow the clock of the test.
  jest.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new DOMException('Timed out', 'TimeoutError')), ms);
    return stop.signal;
  });
  const app = loadApp();
  const source = new FoodSource();
  jest.spyOn(globalThis, 'fetch').mockImplementation(source.fetch as typeof fetch);
  const mine = { own: [] as Own[], entries: [] as Entry[] };
  const from = { own: () => mine.own, entries: () => mine.entries };

  return {
    source,
    mine,
    openSearch() {
      const search = app.foodSearch({ ...from, plain: PLAIN });
      return {
        shown: () => search.shown(),
        names: () => search.shown().rows.map((row) => row.item.name),
        /** Types, and looks 50 ms later: what the phone itself found is there, and nothing was asked for yet. */
        async type(text: string) {
          search.type(text);
          await wait(50);
        },
        /** Types, and looks a second later: a server that is well has answered. */
        async typeAndWait(text: string) {
          search.type(text);
          await wait(1_000);
        },
      };
    },
    /** What the scanner is told, and how many milliseconds it took. Gives up after 20 seconds. */
    async scan(code: string) {
      let told: Awaited<ReturnType<FoodState['lookUpBarcode']>> | undefined;
      let failed: unknown;
      app.lookUpBarcode(code, from).then(
        (answer) => (told = answer),
        (error: unknown) => (failed = error ?? new Error('It failed')),
      );
      let ms = 0;
      for (await wait(0); !told && !failed && ms < 20_000; ms += 100) await wait(100);
      if (failed) throw failed;
      if (!told) throw new Error('No answer after 20 seconds');
      return { ...told, ms };
    },
  };
}
export type FoodPhone = ReturnType<typeof foodPhone>;

export function putAway() {
  jest.restoreAllMocks();
  jest.useRealTimers();
}
