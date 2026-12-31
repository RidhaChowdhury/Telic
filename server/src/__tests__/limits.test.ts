import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ENDPOINTS } from '../../../src/contracts/api/endpoints';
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
const LIMITS = {
  PER_MINUTE_5: limiter(5),
  PER_MINUTE_10: limiter(10),
  PER_MINUTE_30: limiter(30),
  PER_MINUTE_60: limiter(60),
  PER_MINUTE_600: limiter(600),
};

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

it('a new random token on each request does not get a new count, on any kind of endpoint', async () => {
  const random = () => ({ token: randomBytes(32).toString('hex') });
  // Counted by phone, and by person.
  expect(await statuses(31, () => ask('GET', '/v1/me', random()))).toEqual([...Array<number>(30).fill(401), 429]);
  expect(await statuses(61, () => ask('GET', '/v1/entries', random()))).toEqual([...Array<number>(60).fill(401), 429]);
  expect([...counts.keys()].sort()).toEqual(['GET /v1/entries 192.0.2.1', 'GET /v1/me 192.0.2.1', 'any 192.0.2.1']);
});

it('counts an address before anything reads the database, whatever token or path comes', async () => {
  let read = 0;
  const watched = Object.assign(Object.create(db) as TestD1, { prepare: (sql: string) => (read++, db.prepare(sql)) });
  const few = { DB: watched, PER_MINUTE_600: limiter(3) };
  const random = () => ({ token: randomBytes(32).toString('hex') });
  expect(await statuses(3, () => ask('GET', '/v1/me', random(), few))).toEqual([401, 401, 401]);
  expect(read).toBeGreaterThan(0);
  read = 0;
  const { token } = await newPhone(db);
  for (const [method, path, from] of [
    ['GET', '/v1/me', random()],
    ['GET', '/v1/me', { token }],
    ['POST', '/walk/person', random()],
    ['GET', '/nothing', {}],
  ] as const) {
    const over = await ask(method, path, from, few);
    expect(ApiError.parse(await over.json())).toMatchObject({ error: 'rate_limited', retryAfterSec: 60 });
  }
  expect(read).toBe(0);
  expect((await ask('GET', '/v1/me', { token, address: '192.0.2.2' }, few)).status).toBe(200);
});

const none = () => Object.fromEntries(Object.keys(LIMITS).map((name) => [name, undefined]));

it('a server without the bindings answers as before, and the log has the names of what is missing', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const { token } = await newPhone(db);
  log.mockClear();
  expect(new Set(await statuses(40, () => ask('GET', '/v1/me', { token }, none())))).toEqual(new Set([200]));
  expect(log.mock.calls).toEqual(Array.from({ length: 40 }, () => [['PER_MINUTE_600'], ['PER_MINUTE_30']]).flat());
  log.mockRestore();
});

it('the test server has none, and says nothing about it', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const { token } = await newPhone(db);
  log.mockClear();
  expect((await ask('GET', '/v1/me', { token }, { ...none(), ENVIRONMENT: 'staging' })).status).toBe(200);
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

/** The keys that a request from this address counts under, or from none. */
async function keysFor(address: string | null) {
  counts.clear();
  const headers: Record<string, string> = address === null ? {} : { 'CF-Connecting-IP': address };
  const res = await server.fetch(new Request('https://telic.test/v1/devices', { method: 'POST', headers }), {
    DB: db,
    ...LIMITS,
  });
  expect(res.status).toBe(201);
  return [...counts.keys()];
}
const keysOf = (address: string) => [`any ${address}`, `POST /v1/devices ${address}`];

it('counts the whole /64 of an IPv6 address as one, since one customer holds all of it', async () => {
  let n = 0;
  const next = () => ({ address: `2001:db8:1:2::${(++n).toString(16)}` });
  expect(await statuses(5, () => ask('POST', '/v1/devices', next()))).toEqual(Array<number>(5).fill(201));
  expect((await ask('POST', '/v1/devices', { address: '2001:db8:1:2:ffff:ffff:ffff:ffff' })).status).toBe(429);
  expect((await ask('POST', '/v1/devices', { address: '2001:db8:1:3::1' })).status).toBe(201);
});

it('counts that /64 for the flood limit and for a token nobody has', async () => {
  let n = 0;
  const next = () => ({ address: `2001:db8:1:2::${(++n).toString(16)}`, token: randomBytes(32).toString('hex') });
  expect(await statuses(31, () => ask('GET', '/v1/me', next()))).toEqual([...Array<number>(30).fill(401), 429]);
  const few = { PER_MINUTE_600: limiter(32) };
  expect(await statuses(2, () => ask('GET', '/nothing', next(), few))).toEqual([404, 429]);
});

it('reads every way of writing an address as the same one, and IPv4 inside IPv6 as that IPv4', async () => {
  for (const same of ['2001:db8:1:2::1', '2001:0DB8:0001:0002:0000:0000:0000:0001', '2001:db8:1:2:0:0:192.0.2.9'])
    expect(await keysFor(same)).toEqual(keysOf('2001:db8:1:2'));
  expect(await keysFor('2001:db8::1')).toEqual(keysOf('2001:db8:0:0'));
  expect(await keysFor('::1')).toEqual(keysOf('0:0:0:0'));
  for (const same of ['192.0.2.1', '::ffff:192.0.2.1', '::FFFF:c000:0201', '0:0:0:0:0:ffff:192.0.2.1'])
    expect(await keysFor(same)).toEqual(keysOf('192.0.2.1'));
});

it('takes a missing header, or one that is no address, as it is', async () => {
  expect(await keysFor(null)).toEqual(keysOf(''));
  expect(await keysFor('1:2:3')).toEqual(keysOf('1:2:3'));
});

it('lets the request through when a limiter fails, and logs the name of its binding and nothing else', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const broken = {
    limit: async () => {
      throw new Error('2001:db8::1 is secret');
    },
  };
  const { token } = await newPhone(db);
  log.mockClear();
  const down = { PER_MINUTE_600: broken, PER_MINUTE_30: broken };
  expect((await ask('GET', '/v1/me', { token }, down)).status).toBe(200);
  expect(log.mock.calls).toEqual([['PER_MINUTE_600'], ['PER_MINUTE_30']]);
  log.mockRestore();
});

/** server/wrangler.toml as it stands: each [[ratelimits]], and the parts of the file that have one. */
function configured() {
  const file = readFileSync(join(__dirname, '../../wrangler.toml'), 'utf8').replace(/#.*/g, '');
  const parts = file.split(/^(?=\[)/m).filter((part) => part.includes('ratelimits'));
  return {
    heads: parts.map((part) => part.split('\n')[0]),
    bindings: parts.map((part) => {
      const [, name, id, limit, period] =
        /name = "(\w+)"\s+namespace_id = "(\d+)"\s+simple = \{ limit = (\d+), period = (\d+) \}/.exec(part) ?? [];
      return { name, id, limit: Number(limit), period: Number(period) };
    }),
  };
}

describe('wrangler.toml', () => {
  const numbers = [...new Set(Object.values(ENDPOINTS).map(({ perMinute }) => perMinute.limit))].sort((a, b) => a - b);

  it('has one binding for each number of the contract, and none besides, each counting that many a minute', () => {
    const { bindings } = configured();
    expect(bindings.map(({ name }) => name)).toEqual(numbers.map((n) => `PER_MINUTE_${n}`));
    expect(bindings.map(({ limit }) => limit)).toEqual(numbers);
    expect(new Set(bindings.map(({ period }) => period))).toEqual(new Set([60]));
    expect(new Set(bindings.map(({ id }) => id)).size).toBe(numbers.length);
    expect(numbers).toContain(600);
  });

  it('has them for the live server only: the deploy of the test server refuses a name the live one has', () => {
    expect(new Set(configured().heads)).toEqual(new Set(['[[ratelimits]]']));
  });
});
