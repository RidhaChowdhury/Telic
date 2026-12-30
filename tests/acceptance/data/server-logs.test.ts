import { ApiError } from '@/contracts/api/errors';
import { ENDPOINTS, type Endpoint } from '@/contracts/api/endpoints';
import type { ConsentKind } from '@/contracts/consent';

import { emptyD1, type TestD1 } from './d1';
import { ask, newSignedInPhone, stopTheClock, type Phone } from './server';

/**
 * DATA-012, the server's half: a day of use, then everything the server wrote in its log is searched. The reports of the
 * phone are in tests/acceptance/quality/crash-reports.test.ts.
 *
 * A line of the log is one JSON object, or its text, with at least `route` as src/contracts/api/endpoints.ts writes it,
 * `status`, and `requestId`. docs/ARCHITECTURE.md, section 10: "route, status, time and a request id, never a body".
 */
const EMAIL = 'ada.invented@example.test';
const IDENTITY = `${Buffer.from('{"alg":"RS256","kid":"test"}').toString('base64url')}.${Buffer.from(
  JSON.stringify({ sub: '000101.ada', email: EMAIL }),
).toString('base64url')}.c2lnbmVk`;
const MESSAGE = 'My left knee hurts';
const FOOD = 'Overnight oats';
const BARCODE = '0000000081437';
const HEALTH = ['81.437', '47.25', '473.176', FOOD, encodeURIComponent(FOOD), BARCODE];
const MORNING = '2026-12-30T09:00:00.000Z';

const METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const;
let written: unknown[][];
let db: TestD1;
let phone: Phone;
const realFetch = globalThis.fetch;

/** The whole log as one text. An error is read with its message and stack, as Cloudflare shows it. */
const log = () =>
  written
    .flat()
    .map((part) =>
      typeof part === 'string' ? part : part instanceof Error ? `${part.stack} ${part.message}` : JSON.stringify(part),
    )
    .join('\n');

const lines = () =>
  written.flat().flatMap((part): Record<string, unknown>[] => {
    try {
      const line: unknown = typeof part === 'string' ? JSON.parse(part) : part;
      return typeof line === 'object' && line !== null ? [line as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
const lineOf = (route: string, status: number) => lines().find((l) => l.route === route && l.status === status);

const foundIn = (text: string, words: readonly string[]) => words.filter((w) => text.includes(w));
const change = (id: string, body: object) => ({ id, deleted: false, editedAt: MORNING, baseVersion: 0, body });

/** Every kind of thing a phone sends, right and wrong. Gives back the token that some of it was asked with. */
async function aTestDay() {
  const made = await ask(db, 'POST', '/v1/devices', { adult: true });
  const { token } = made.body as { token: string };
  for (const kind of ['training', 'food', 'recovery', 'body', 'coach', 'food_photo'] satisfies ConsentKind[])
    await phone.answer(kind, true, MORNING);
  const item = { key: 'oats', name: FOOD, brand: null, servingLabel: '1 bowl', barcode: BARCODE };
  const day = '2026-12-30';
  await phone.send('POST', '/v1/entries', {
    changes: [
      change('water:w1', { id: 'w1', day, at: MORNING, ml: 473.176, vessel: null }),
      change('food:f1', {
        id: 'f1',
        day,
        at: MORNING,
        meal: 'breakfast',
        item: { ...item, perServing: { kcal: 310, proteinG: 11, carbsG: 50, fatG: 7 } },
        quantity: 1,
        source: 'barcode',
      }),
      // Two that are wrong, so the server has something to say about them.
      change('measure:m1', { id: 'm1', day, kg: '81.437 kg' }),
      change('day:2026-12-30', { day, hrvMs: '47.25 ms' }),
    ],
  });
  await phone.send('POST', '/v1/entries', { note: `${EMAIL} weighs 81.437 kg` });
  await phone.send('GET', '/v1/entries');
  await phone.send('POST', '/v1/coach/turns', { turnId: 'turn-1', text: MESSAGE });
  await phone.send('POST', '/v1/foods/photo', { photoId: 'photo-1', note: FOOD });
  await ask(db, 'GET', `/v1/foods/search?q=${encodeURIComponent(FOOD)}`, undefined, token);
  await ask(db, 'GET', `/v1/foods/barcode/${BARCODE}`, undefined, token);
  await ask(db, 'GET', '/v1/me', undefined, token);
  await ask(db, 'POST', '/v1/auth/apple', { identityToken: IDENTITY, name: null }, token);
  await ask(db, 'GET', '/v1/me', undefined, token.replace(/.$/, 'x'));
  return token;
}

beforeEach(async () => {
  stopTheClock();
  written = [];
  for (const method of METHODS)
    jest.spyOn(console, method).mockImplementation((...parts: unknown[]) => {
      written.push(parts);
    });
  globalThis.fetch = (async () => {
    throw new Error('No network in tests');
  }) as typeof fetch;
  db = emptyD1();
  phone = await newSignedInPhone(db);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('the log of a test day', () => {
  it.each([
    ['health value or food', HEALTH],
    ['message text', [MESSAGE]],
    ['email', [EMAIL]],
  ])('[DATA-012] holds no %s', async (_, words) => {
    await aTestDay();
    expect(lineOf('POST /v1/entries', 200)).toBeDefined();
    expect(foundIn(log(), words)).toEqual([]);
  });

  it('[DATA-012] holds no token, of a phone or of Apple', async () => {
    const token = await aTestDay();
    expect(lineOf('GET /v1/me', 200)).toBeDefined();
    expect(foundIn(log(), [token, token.slice(0, -1), ...IDENTITY.split('.')])).toEqual([]);
  });
});

/** Everything of release 1 but the health check, which anybody may call at any time. */
const ROUTES = Object.entries<Endpoint>(ENDPOINTS)
  .filter(([route, e]) => e.release === 'R1' && route !== 'GET /v1/health')
  .map(([route]) => route);

/** A request for this route in which every part a person can fill holds something that may not be written down. */
const nosy = (route: string) => {
  const [method = '', path = ''] = route.split(' ');
  const filled = path.replace('{code}', BARCODE).replace(/\{\w+\}/g, encodeURIComponent(MESSAGE));
  const body = method === 'GET' ? undefined : { text: MESSAGE, note: `${EMAIL} ate ${FOOD}`, kg: 81.437 };
  return phone.send(method, `${filled}?q=${encodeURIComponent(FOOD)}&email=${EMAIL}`, body);
};

describe('one request', () => {
  it.each(ROUTES)('[DATA-012] %s is in the log with its status and a request id', async (route) => {
    const { status } = await nosy(route);
    expect(lineOf(route, status)).toMatchObject({ requestId: expect.stringMatching(/.+/) });
  });

  it.each(ROUTES)('[DATA-012] %s leaves nothing in the log of what was in its address or body', async (route) => {
    const { status } = await nosy(route);
    expect(lineOf(route, status)).toBeDefined();
    expect(foundIn(log(), [...HEALTH, MESSAGE, encodeURIComponent(MESSAGE), EMAIL])).toEqual([]);
  });

  it('[DATA-012] that was refused has the same request id in its answer and in the log', async () => {
    const { status, body } = await phone.send('POST', '/v1/entries', { changes: 'none' });
    expect(lineOf('POST /v1/entries', status)?.requestId).toBe(ApiError.parse(body).requestId);
  });

  it('[DATA-012] for an address that does not exist is logged without that address', async () => {
    await phone.send('GET', `/v1/${EMAIL}/81.437`);
    expect(lines().some((l) => l.status === 404)).toBe(true);
    expect(foundIn(log(), [EMAIL, '81.437'])).toEqual([]);
  });
});

describe('when the database fails and says what it was given', () => {
  const says = `D1_ERROR: UNIQUE constraint failed at '${EMAIL}', '81.437', '${MESSAGE}'`;
  const failing = (thrown: unknown) => {
    const fail = () => {
      throw thrown;
    };
    const base = emptyD1();
    // Also with the call that later tests make for each request.
    return Object.assign(base, { prepare: fail, batch: fail, exec: fail, forOneCall: () => base }) as unknown as TestD1;
  };

  it.each([
    ['an error', new Error(says)],
    ['an error below another', new Error('Not saved', { cause: new Error(says) })],
    ['only a text', says],
  ])('[DATA-012] the log has the request id of the answer and not what was said: %s', async (_, thrown) => {
    const { status, body } = await ask(failing(thrown), 'POST', '/v1/devices', { adult: true });
    expect(status).toBe(500);
    expect(lineOf('POST /v1/devices', 500)?.requestId).toBe(ApiError.parse(body).requestId);
    expect(foundIn(log(), [EMAIL, '81.437', MESSAGE])).toEqual([]);
  });
});
