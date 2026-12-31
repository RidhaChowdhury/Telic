import { webcrypto } from 'node:crypto';

import { ENDPOINTS } from '../../../src/contracts/api/endpoints';
import type { ConsentKind } from '../../../src/contracts/consent';
import type { TestD1 } from '../../../tests/acceptance/data/d1';
import worker from '../index';

/** Phones that call the server, and an Apple that signs for them. Everybody here is invented. */
const server = worker as unknown as { fetch(request: Request, env: unknown): Promise<Response> };

/** The rate limit bindings of wrangler.toml, which here never say no. limits.test.ts has ones that count. */
const UNLIMITED = Object.fromEntries(
  Object.values(ENDPOINTS).map(({ perMinute }) => [`PER_MINUTE_${perMinute.limit}`, { limit: async () => ({ success: true }) }]),
);

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const pair = webcrypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);

export const appleKeys = async () =>
  Response.json({ keys: [{ ...(await webcrypto.subtle.exportKey('jwk', (await pair).publicKey)), kid: 'k' }] });

async function appleToken(sub: string) {
  const said = `${enc({ alg: 'RS256', kid: 'k' })}.${enc({ iss: 'https://appleid.apple.com', aud: 'com.telic.ios', exp: Date.now() / 1000 + 600, sub })}`;
  const signature = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', (await pair).privateKey, new TextEncoder().encode(said));
  return `${said}.${Buffer.from(signature).toString('base64url')}`;
}

export interface Answer {
  status: number;
  body: {
    token?: string;
    account?: string;
    error?: string;
    consent?: string;
    requestId?: string;
    accepted?: string[];
    versions?: Record<string, number>;
    stale?: { id: string; version: number; deleted: boolean }[];
    cursor?: string;
    more?: boolean;
    invalid?: { id: string; reason: string; field: string | null }[];
    entries?: { id: string; body: unknown }[];
    deleted?: string[];
    consents?: { kind: string; granted: boolean; at: string }[];
  };
}

export async function call(
  db: unknown,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  vars: Readonly<Record<string, string>> = {},
): Promise<Answer> {
  const init = body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) };
  const res = await server.fetch(new Request(`https://telic.test${path}`, { method, headers, ...init }), {
    DB: db,
    VERSION: 'abc',
    ...UNLIMITED,
    ...vars,
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Answer['body'] };
}

/** `old` is a build from before release 1: it does not say which app it is. */
export function phoneWith(db: TestD1, token: string, old = false) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...(old ? {} : { 'X-Telic-App': '1.0.0 (1)' }) };
  const send = (method: string, path: string, body?: unknown) => call(db, method, path, body, headers);
  return {
    token,
    send,
    /** Null deletes. */
    push: (records: Record<string, unknown>) =>
      send('POST', '/v1/entries', {
        changes: Object.entries(records).map(([id, body]) => ({ id, deleted: body === null, body })),
      }),
    answer: (kind: ConsentKind, granted: boolean, at: string) =>
      send('PUT', '/v1/consents', { consents: [{ kind, granted, at, wording: '2026-12-30' }] }),
    signIn: async (sub: string, name: string | null = null) =>
      send('POST', '/v1/auth/apple', { identityToken: await appleToken(sub), name }),
    held: async () =>
      Object.fromEntries(((await send('GET', '/v1/entries')).body.entries ?? []).map((e) => [e.id, e.body] as const)),
  };
}

export async function newPhone(db: TestD1, old = false) {
  const made = await call(db, 'POST', '/v1/devices');
  return phoneWith(db, made.body.token ?? '', old);
}

/** A phone may back up only once somebody has signed in on it. */
export async function signedInPhone(db: TestD1, sub = 'sub-a', old = false) {
  const phone = await newPhone(db, old);
  await phone.signIn(sub);
  return phone;
}

/** The same database, with a whole other call run just before one of this call's own. */
export function interrupted(db: TestD1, at: number, other: () => Promise<unknown>) {
  let asked = 0;
  const turn = async () => {
    if (asked++ === at) await other();
  };
  type Real = ReturnType<TestD1['prepare']>;
  const wrap = (real: Real): Real =>
    Object.assign(Object.create(real) as Real, {
      real,
      bind: (...values: unknown[]) => wrap(real.bind(...values)),
      first: async () => (await turn(), real.first()),
      all: async () => (await turn(), real.all()),
      run: async () => (await turn(), real.run()),
    });
  const through = Object.assign(Object.create(db) as TestD1, {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: async (all: { real: Real }[]) => (await turn(), db.batch(all.map((s) => s.real))),
  });
  return { through, asked: () => asked };
}

export const NINE = '2026-12-29T09:00:00.000Z';
export const TEN = '2026-12-29T10:00:00.000Z';
export const ELEVEN = '2026-12-29T11:00:00.000Z';

/** Records as the app before release 1 sends them, small but right. */
export const food = (id: string, name = 'Porridge') => ({
  id,
  day: '2026-12-29',
  at: NINE,
  meal: 'breakfast',
  item: {
    key: `quick:${name}:310`,
    name,
    brand: null,
    servingLabel: '1 bowl',
    perServing: { kcal: 310, proteinG: null, carbsG: null, fatG: null },
    barcode: null,
  },
  quantity: 1,
  source: 'quick',
});
export const routine = (id: string) => ({ id, name: 'Legs', exercises: [], order: 0 });
export const workout = (id: string, exercises: unknown[] = []) => ({
  id,
  kind: 'lift',
  title: 'Legs',
  day: '2026-12-29',
  startedAt: NINE,
  endedAt: TEN,
  run: null,
  mobility: null,
  notes: '',
  exercises,
});
