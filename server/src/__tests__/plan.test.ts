import { createHash } from 'node:crypto';

import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { message, RevenueCat, REVENUECAT_KEY, type Purchase } from '../../../tests/acceptance/paying/revenuecat';
import worker from '../index';
import { countAnswer, takeTry, type Outcome, type PlanEnv, type Try } from '../services/entitlement';
import { limitsOf, NOTHING, standingOf, worthNow } from '../services/entitlement/rules';

import { appleKeys, phoneWith } from './phones';

const SECRET = 'hook-secret';
const LIMITS = {
  tasteMessages: 1,
  tastePhotos: 1,
  messagesADay: 2,
  photosADay: 1,
  stopADayMicroUsd: 100,
  foundingEndsAt: null,
};
const NOW = '2026-12-30T12:00:00.000Z';
const YEARLY: Purchase = { product: 'pro_yearly', until: '2027-12-30T12:00:00.000Z' };

const server = worker as unknown as { fetch(request: Request, env: unknown): Promise<Response> };

let db: TestD1;
let revenueCat: RevenueCat;
let vars: Record<string, string>;
const realFetch = globalThis.fetch;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(NOW), doNotFake: ['setImmediate', 'setTimeout', 'clearTimeout', 'nextTick'] });
  db = emptyD1();
  revenueCat = new RevenueCat();
  // As on the test server, which has no rate limit bindings and says nothing about it.
  vars = {
    ENVIRONMENT: 'staging',
    REVENUECAT_SECRET_KEY: REVENUECAT_KEY,
    REVENUECAT_WEBHOOK_SECRET: SECRET,
    PLAN_LIMITS: JSON.stringify(LIMITS),
  };
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const request = new Request(input, init);
    return new URL(request.url).hostname === 'appleid.apple.com' ? appleKeys() : revenueCat.answer(request);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

const env = () => ({ DB: db, ...vars }) as unknown as PlanEnv;
const later = (iso: string) => jest.setSystemTime(new Date(iso));

async function call(method: string, path: string, token: string, body?: unknown) {
  const init = body === undefined ? {} : { body: JSON.stringify(body) };
  const headers = { Authorization: `Bearer ${token}`, 'X-Telic-App': '1.0.0 (1)' };
  const res = await server.fetch(new Request(`https://telic.test${path}`, { method, headers, ...init }), env());
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
}

async function phone() {
  const made = await call('POST', '/v1/devices', '', { adult: true });
  const token = String(made.body.token);
  const me = phoneWith(db, token);
  await call('PUT', '/v1/consents', token, { consents: [{ kind: 'coach', granted: true, at: NOW, wording: 'w' }] });
  return {
    ...me,
    token,
    person: () =>
      String(
        db.rows('SELECT person_id AS id FROM devices WHERE token_hash = ?', createHash('sha256').update(token).digest('hex'))[0]
          ?.id,
      ),
    me: async () => (await call('GET', '/v1/me', token)).body,
    coach: () => call('POST', '/v1/coach/turns', token, {}),
    signIn: (sub: string) => call('POST', '/v1/auth/apple', token, undefined).then(() => me.signIn(sub)),
  };
}
type Phone = Awaited<ReturnType<typeof phone>>;

const tell = (told: object) => call('POST', '/v1/webhooks/revenuecat', SECRET, told);
const buys = async (person: string, bought: Purchase = YEARLY) => {
  revenueCat.knows(person, bought);
  expect((await tell(message('INITIAL_PURCHASE', person, bought))).status).toBe(200);
};
const one = (person: string, id: string, what: Try['what'] = 'coach'): Try => ({ person, what, id, now: NOW });
const ends = (answer: Try, outcome: Outcome) => countAnswer(env(), { ...answer, outcome });
const used = () => db.rows("SELECT coalesce(sum(used), 0) AS n FROM usage WHERE what = 'coach'")[0]?.n;

describe('taking a try before the model is asked', () => {
  let person: string;
  beforeEach(async () => (person = (await phone()).person()));

  it('gives the last one to one of two calls at once', async () => {
    const got = await Promise.all([takeTry(env(), one(person, 'a')), takeTry(env(), one(person, 'b'))]);
    expect(got.filter(Boolean)).toHaveLength(1);
    expect(used()).toBe(1);
  });

  it('takes nothing more for the same id, before and after its answer', async () => {
    expect(await takeTry(env(), one(person, 'a'))).toBe(true);
    expect(await takeTry(env(), one(person, 'a'))).toBe(true);
    await ends(one(person, 'a'), 'answered');
    await ends(one(person, 'a'), 'answered');
    expect(await takeTry(env(), one(person, 'a'))).toBe(true);
    expect(used()).toBe(1);
  });

  it.each(['refused', 'failed', 'safety'] as const)('gives it back when the answer ended as %s', async (outcome) => {
    await takeTry(env(), one(person, 'a'));
    await ends(one(person, 'a'), outcome);
    await ends(one(person, 'a'), outcome);
    expect(used()).toBe(0);
    expect(await takeTry(env(), one(person, 'b'))).toBe(true);
  });

  it('does not give back what an answer has cost when the same id fails later', async () => {
    await ends(one(person, 'a'), 'answered');
    await ends(one(person, 'a'), 'failed');
    expect(used()).toBe(1);
  });
});

describe('somebody who pays', () => {
  let me: Phone;
  beforeEach(async () => {
    me = await phone();
    await buys(me.person());
  });

  it('has the cap of the day, told with when the next one starts', async () => {
    for (const id of ['a', 'b']) expect(await takeTry(env(), one(me.person(), id))).toBe(true);
    expect(await takeTry(env(), one(me.person(), 'c'))).toBe(false);
    expect(await me.coach()).toMatchObject({
      status: 429,
      body: { error: 'cap_reached', resetsAt: '2026-12-31T00:00:00.000Z' },
    });
    later('2026-12-31T00:00:00.000Z');
    expect((await me.coach()).status).toBe(501);
  });

  it('is told to rest once the spending of the day is reached', async () => {
    db.rows("INSERT INTO spend_days (day, micro_usd) VALUES ('2026-12-30', 100)");
    expect(await me.coach()).toMatchObject({ status: 503, body: { error: 'resting' } });
  });

  it('loses the plan within a day when the message about a refund was lost', async () => {
    revenueCat.knows(me.person(), { ...YEARLY, refundedAt: '2026-12-30T18:00:00.000Z' });
    later('2026-12-31T12:00:00.000Z');
    expect(await me.me()).toMatchObject({ plan: 'free', state: 'expired', founder: false });
  });

  it('loses it to whom RevenueCat moved it, by a message that names no app user', async () => {
    const other = await phone();
    const [from, to] = [me.person(), other.person()];
    revenueCat.knows(from, null);
    revenueCat.knows(to, YEARLY);
    const event = { id: 't1', type: 'TRANSFER', event_timestamp_ms: 1, transferred_from: [from], transferred_to: [to] };
    expect((await tell({ api_version: '1.0', event })).status).toBe(200);
    expect(await me.me()).toMatchObject({ plan: 'free' });
    expect(await other.me()).toMatchObject({ plan: 'pro' });
  });

  it('is told which plan comes next, until it has come', async () => {
    await tell(message('INITIAL_PURCHASE', me.person(), YEARLY, { type: 'PRODUCT_CHANGE', new_product_id: 'pro_monthly' }));
    expect(await me.me()).toMatchObject({ productId: 'pro_yearly', nextProductId: 'pro_monthly' });
    await buys(me.person(), { ...YEARLY, product: 'pro_monthly' });
    expect(await me.me()).toMatchObject({ productId: 'pro_monthly', nextProductId: null });
  });
});

describe('when the message about a first purchase was lost', () => {
  it('asks RevenueCat before it refuses, and not again within a minute', async () => {
    const me = await phone();
    await ends(one(me.person(), 'a'), 'answered');
    expect((await me.coach()).status).toBe(402);
    revenueCat.knows(me.person(), YEARLY);
    expect((await me.coach()).status).toBe(402);
    expect(revenueCat.asked).toHaveLength(1);
    later('2026-12-30T12:01:00.000Z');
    expect((await me.coach()).status).toBe(501);
  });
});

describe('messages', () => {
  it('are looked up once each, and again when RevenueCat could not be asked', async () => {
    const me = await phone();
    const told = message('INITIAL_PURCHASE', me.person(), YEARLY);
    revenueCat.knows(me.person(), YEARLY);
    revenueCat.trouble = 'an error';
    expect((await tell(told)).status).toBe(502);
    revenueCat.trouble = null;
    expect((await tell(told)).status).toBe(200);
    expect((await tell(told)).status).toBe(200);
    expect(revenueCat.asked).toEqual([me.person()]);
  });

  it('are refused for later on a server without the key of RevenueCat', async () => {
    const me = await phone();
    delete vars.REVENUECAT_SECRET_KEY;
    expect((await tell(message('RENEWAL', me.person(), YEARLY))).status).toBe(500);
    expect(db.rows('SELECT * FROM hook_events')).toEqual([]);
  });
});

describe('signing in', () => {
  it('keeps the id a purchase was made under, asks about it, and it goes when the account does', async () => {
    const first = await phone();
    await first.signIn('sub-a');
    const account = first.person();
    const me = await phone();
    const nameless = me.person();
    await buys(nameless);
    await me.signIn('sub-a');
    expect(db.rows('SELECT customer_id, person_id FROM purchase_ids')).toEqual([{ customer_id: nameless, person_id: account }]);
    // A phone nobody signed in on, deleted: what RevenueCat is asked to remove.
    const removed: string[] = [];
    const before = revenueCat.answer.bind(revenueCat);
    revenueCat.answer = async (request) => {
      if (request.method !== 'DELETE') return before(request);
      removed.push(new URL(request.url).pathname.split('/').pop() ?? '');
      return Response.json({ deleted: true });
    };
    db.rows('UPDATE people SET apple_sub = NULL WHERE id = ?', account);
    expect((await call('DELETE', '/v1/me', me.token, { appleCode: null })).status).toBe(204);
    expect(removed.sort()).toEqual([account, nameless].sort());
    expect(db.rows('SELECT * FROM purchase_ids')).toEqual([]);
  });

  it('takes no plan away when only one of the two ids answers', async () => {
    const first = await phone();
    await first.signIn('sub-a');
    const me = await phone();
    const nameless = me.person();
    await buys(nameless);
    await me.signIn('sub-a');
    const before = revenueCat.answer.bind(revenueCat);
    revenueCat.answer = async (request) =>
      request.url.endsWith(nameless) ? new Response(null, { status: 500 }) : before(request);
    expect((await call('POST', '/v1/plan/refresh', me.token)).status).toBe(502);
    expect(await me.me()).toMatchObject({ plan: 'pro' });
  });

  it('with a second Apple ID on the same phone does not start the free tries again', async () => {
    const me = await phone();
    await me.signIn('sub-a');
    await ends(one(me.person(), 'a'), 'answered');
    await me.signIn('sub-b');
    expect((await call('GET', '/v1/plan', me.token)).body).toMatchObject({ messagesLeft: 0, photosLeft: 1 });
  });
});

describe('the rules', () => {
  it('reads a number that is missing or broken as 0, which refuses', () => {
    const zero = limitsOf(undefined);
    expect(zero).toEqual({ ...limitsOf('{'), foundingEndsAt: null });
    expect(Object.values(zero)).toEqual([0, 0, 0, 0, 0, null]);
    expect(limitsOf('{"tasteMessages":-1,"tastePhotos":"2","photosADay":3,"foundingEndsAt":"soon"}')).toEqual({
      ...zero,
      photosADay: 3,
    });
    expect(limitsOf('null')).toEqual(zero);
  });

  it('gives a plan with no end to nobody who has no entitlement, and keeps one that has', () => {
    const nothing = { subscriber: { entitlements: {}, subscriptions: {} } };
    expect(standingOf(nothing, NOW)).toBe(NOTHING);
    const forever = { product_identifier: 'granted', expires_date: null, grace_period_expires_date: null, purchase_date: null };
    expect(standingOf({ subscriber: { entitlements: { pro: forever }, subscriptions: {} } }, NOW)).toMatchObject({
      plan: 'pro',
      state: 'active',
      endsAt: null,
    });
  });

  it('holds the last answer for 3 days past the end, to the second', () => {
    const paid = { ...NOTHING, plan: 'pro', state: 'active', endsAt: NOW, founder: true } as const;
    expect(worthNow(paid, '2027-01-02T11:59:59.999Z').plan).toBe('pro');
    expect(worthNow(paid, '2027-01-02T12:00:00.000Z')).toMatchObject({ plan: 'free', state: 'expired', founder: false });
  });
});
