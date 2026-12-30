import type { FoodItem } from '@/domain/log';

import type { Phone } from './app';

/**
 * Everything a phone asks of any server, and the app's own calls that are not a sync. The calls are the ones its screens
 * make today, so a kind of data that slips into one of them is heard here.
 */
export interface Heard {
  readonly method: string;
  readonly url: string;
  readonly body: string;
  /** The whole request as one text: method, address, headers and body. */
  readonly text: string;
}

/** What the food database answers, for any search and any barcode. */
const BANANA = { code: '0000000000017', product_name: 'Banana', nutriments: { 'energy-kcal_100g': 89 } };
const isFoodDatabase = (host: string) => host === 'openfoodfacts.org' || host.endsWith('.openfoodfacts.org');

/** Writes down each request this phone makes from now on, on its way to where it goes. `instead` may answer it. */
export function listenTo(phone: Phone, instead: (r: Heard) => Response | undefined = () => undefined): Heard[] {
  const heard: Heard[] = [];
  const onward = phone.network.fetch;
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const body = await request.clone().text();
    const { method, headers } = request;
    const url = decodeURIComponent(request.url);
    const said = { method, url, body, text: [`${method} ${url}`, ...[...headers].map((h) => h.join(': ')), body].join('\n') };
    heard.push(said);
    if (isFoodDatabase(new URL(request.url).hostname)) return Response.json({ status: 1, product: BANANA, products: [BANANA] });
    return instead(said) ?? onward(request);
  };
  Object.assign(phone.network, { fetch });
  return heard;
}

/** Loads part of the app on this phone, as its own code would, and runs it with this phone's network. */
export function partOf<T extends object>(phone: Phone, load: () => T) {
  let part!: T;
  jest.isolateModules(() => {
    for (const [name, stand] of Object.entries(phone.under)) jest.doMock(name, () => stand);
    jest.doMock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
    part = load();
  });
  return async <R>(work: (loaded: T) => Promise<R>): Promise<R> => {
    const before = globalThis.fetch;
    globalThis.fetch = phone.network.fetch as typeof fetch;
    try {
      return await work(part);
    } finally {
      await phone.does();
      globalThis.fetch = before;
    }
  };
}

/** What the Coach tab does when a question is sent. When the coach gets another call, only this changes. */
export function askTheCoach(phone: Phone, question: string): Promise<unknown> {
  const run = partOf(phone, () => jest.requireActual<typeof import('@/data/api')>('@/data/api'));
  return run((api) => api.sendCoachMessage(question, phone.log.consents.coach?.granted === true));
}

/** What the food screen and the scanner do. When food gets another source, only this changes. */
export function findFood(phone: Phone, words: string, barcode: string): Promise<{ found: FoodItem[]; scanned: FoodItem | null }> {
  const run = partOf(phone, () => jest.requireActual<typeof import('@/data/foods')>('@/data/foods'));
  return run(async (foods) => ({ found: await foods.searchFoods(words), scanned: await foods.lookupBarcode(barcode) }));
}
