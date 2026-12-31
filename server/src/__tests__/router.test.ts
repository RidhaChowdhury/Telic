import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { json } from '../http';
import { answer, type Routes } from '../router';

import { appleKeys, newPhone, NINE, signedInPhone } from './phones';

/** What the contract asks is asked before a route runs, so a route never has to ask it again. */
let db: TestD1;
const realFetch = globalThis.fetch;
beforeEach(() => {
  db = emptyD1();
  globalThis.fetch = appleKeys as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ran = jest.fn();
const ROUTES: Routes = {
  'GET /v1/foods/barcode/{code}': async ({ params, who }) => {
    ran();
    return json({ code: params.code, device: typeof who.device });
  },
  'GET /v1/entries': async ({ query }) => json({ limit: query.limit }),
  'PUT /v1/consents': async ({ body }) => json({ n: body.consents.length }),
};
beforeEach(() => ran.mockClear());

async function ask(method: string, path: string, token?: string, body?: string) {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const request = new Request(`https://telic.test${path}`, { method, headers, ...(body === undefined ? {} : { body }) });
  const res = await answer(ROUTES, request, { DB: db as never }, NINE);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

it('gives a route what is in the path, checked', async () => {
  const { token } = await newPhone(db);
  expect(await ask('GET', '/v1/foods/barcode/012345678905', token)).toEqual({
    status: 200,
    body: { code: '012345678905', device: 'string' },
  });
  ran.mockClear();
  for (const code of ['12', 'abcdefgh', '%E0%A4%A']) {
    const { status } = await ask('GET', `/v1/foods/barcode/${code}`, token);
    expect([400, 404]).toContain(status);
  }
  expect(ran).not.toHaveBeenCalled();
});

it('asks for a token before it looks at anything a phone sent, and says nothing else about it', async () => {
  expect((await ask('PUT', '/v1/consents', undefined, '{')).status).toBe(401);
  expect((await ask('GET', '/v1/foods/barcode/x')).status).toBe(401);
  expect((await ask('GET', '/v1/entries', 'short')).status).toBe(401);
});

it('asks for a sign-in only where the contract does', async () => {
  const { token } = await newPhone(db);
  expect((await ask('GET', '/v1/entries', token)).status).toBe(401);
  expect((await ask('PUT', '/v1/consents', token, '{"consents":[]}')).status).toBe(200);
  expect((await ask('GET', '/v1/entries?limit=20', (await signedInPhone(db)).token)).body).toEqual({ limit: 20 });
});

it.each([
  ['a query outside its limits', 'GET', '/v1/entries?limit=501', undefined, 400, 'limit'],
  ['a body that is not JSON', 'PUT', '/v1/consents', '{', 400, undefined],
  ['no body where there must be one', 'PUT', '/v1/consents', undefined, 400, '(body)'],
  ['a body in another shape', 'PUT', '/v1/consents', '{"consents":[{"kind":"x"}]}', 400, 'consents.0.kind'],
  ['a body over its limit', 'PUT', '/v1/consents', ' '.repeat(16 * 1024 + 1), 413, undefined],
])('refuses %s, and names the field but not what was in it', async (_, method, path, body, status, field) => {
  const refused = await ask(method, path, (await signedInPhone(db)).token, body);
  expect(refused).toMatchObject({ status, ...(field ? { body: { field } } : {}) });
});

it('knows an endpoint that is not built, or not there', async () => {
  const phone = await signedInPhone(db);
  for (const path of ['/v1/plan', '/v1/nothing', '/'])
    expect(await ask('GET', path, phone.token)).toMatchObject({ status: 404, body: { error: 'not_found' } });
  await phone.answer('coach', true, NINE);
  // A paid one asks for its plan too: here there are no limits set, so there is no free try.
  expect((await ask('POST', '/v1/coach/turns', phone.token, '{}')).status).toBe(402);
  await phone.answer('training', true, NINE);
  expect((await ask('POST', '/v1/exercises/match', phone.token, '{}')).status).toBe(501);
});
