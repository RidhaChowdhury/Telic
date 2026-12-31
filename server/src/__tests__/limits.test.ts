import { ApiError } from '../../../src/contracts/api/errors';
import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import worker from '../index';

import { appleKeys, newPhone, signedInPhone } from './phones';

/** Cloudflare's binding, only pretended: it counts each key exactly. */
const server = worker as unknown as { fetch(request: Request, env: unknown): Promise<Response> };
let db: TestD1;
let counts: Map<string, number>;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  counts = new Map();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const limiter = (most: number) => ({
  limit: async ({ key }: { key: string }) => {
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return { success: n <= most };
  },
});
const LIMITS = { PER_MINUTE_5: limiter(5), PER_MINUTE_10: limiter(10), PER_MINUTE_30: limiter(30), PER_MINUTE_60: limiter(60) };

async function ask(method: string, path: string, from: { token?: string; address?: string } = {}, more = {}) {
  const headers: Record<string, string> = { 'CF-Connecting-IP': from.address ?? '192.0.2.1' };
  if (from.token) headers.Authorization = `Bearer ${from.token}`;
  return server.fetch(new Request(`https://telic.test${path}`, { method, headers }), { DB: db, ...LIMITS, ...more });
}
const statuses = async (n: number, one: () => Promise<Response>) => {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((await one()).status);
  return out;
};

it('one address registers five phones a minute, and then is told how long to wait', async () => {
  expect(await statuses(5, () => ask('POST', '/v1/devices'))).toEqual([201, 201, 201, 201, 201]);
  const over = await ask('POST', '/v1/devices');
  expect(over.status).toBe(429);
  expect(ApiError.parse(await over.json())).toMatchObject({ error: 'rate_limited', retryAfterSec: 60 });
  expect(db.rows('SELECT count(*) AS n FROM devices')).toEqual([{ n: 5 }]);
  expect((await ask('POST', '/v1/devices', { address: '192.0.2.2' })).status).toBe(201);
});

it('counts a phone by its token, and each endpoint on its own', async () => {
  const [a, b] = [await newPhone(db), await newPhone(db)];
  expect(new Set(await statuses(30, () => ask('GET', '/v1/me', a)))).toEqual(new Set([200]));
  expect((await ask('GET', '/v1/me', { ...a, address: '192.0.2.2' })).status).toBe(429);
  expect((await ask('GET', '/v1/me', b)).status).toBe(200);
  expect((await ask('DELETE', '/v1/devices/current', a)).status).toBe(204);
});

it('counts a token that nobody has by the address, so inventing a new one each time does not help', async () => {
  const phone = await newPhone(db);
  let n = 0;
  const invented = () => ({ token: String(n++).padStart(64, '0') });
  const asked = await statuses(40, () => ask('GET', '/v1/me', invented()));
  expect(asked).toEqual([...Array<number>(30).fill(401), ...Array<number>(10).fill(429)]);
  expect(await statuses(12, () => ask('DELETE', '/v1/entries?kind=water', invented()))).toEqual([
    ...Array<number>(10).fill(401),
    ...Array<number>(2).fill(429),
  ]);
  expect((await ask('GET', '/v1/me', { ...invented(), address: '192.0.2.2' })).status).toBe(401);
  // A real phone behind the same address is not held up by it.
  expect((await ask('GET', '/v1/me', phone)).status).toBe(200);
});

it('counts all phones of a person together where the contract says so', async () => {
  const [a, b, other] = [await signedInPhone(db), await signedInPhone(db), await signedInPhone(db, 'sub-b')];
  const deletes = (phone: { token: string }) => () => ask('DELETE', '/v1/entries?kind=water', phone);
  expect(new Set([...(await statuses(5, deletes(a))), ...(await statuses(5, deletes(b)))])).toEqual(new Set([204]));
  expect((await deletes(a)()).status).toBe(429);
  expect((await deletes(other)()).status).toBe(204);
});

it('never counts by the token itself, only by its hash', async () => {
  const { token } = await newPhone(db);
  await ask('GET', '/v1/me', { token });
  expect([...counts.keys()].filter((key) => key.includes(token))).toEqual([]);
});

it('a server without the bindings answers as before', async () => {
  const { token } = await newPhone(db);
  const none = Object.fromEntries(Object.keys(LIMITS).map((name) => [name, undefined]));
  expect(new Set(await statuses(40, () => ask('GET', '/v1/me', { token }, none)))).toEqual(new Set([200]));
});
