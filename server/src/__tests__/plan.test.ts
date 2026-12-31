import { createHash } from 'node:crypto';

import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import { message, RevenueCat, REVENUECAT_KEY, type Purchase } from '../../../tests/acceptance/paying/revenuecat';
import { DEFAULT_COACH } from '../../../src/contracts/entities/coach';
import worker from '../index';
import { answer, type Env } from '../router';
import { countAnswer, refresh, takeTry, type Outcome, type PlanEnv, type Try } from '../services/entitlement';
import { limitsOf, NOTHING, standingOf, worthNow } from '../services/entitlement/rules';

import { appleKeys, interrupted, phoneWith } from './phones';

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
  const yes = (kind: string) => ({ kind, granted: true, at: NOW, wording: 'w' });
  await call('PUT', '/v1/consents', token, { consents: [yes('coach'), yes('food_photo')] });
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
const ends = (answer: Try, outcome: Outcome) => countAnswer(env(), { ...answer, takenAt: answer.now, outcome });
const used = () => db.rows("SELECT coalesce(sum(used), 0) AS n FROM usage WHERE what = 'coach'")[0]?.n;

describe('taking a try before the model is asked', () => {
  let person: string;
  beforeEach(async () => (person = (await phone()).person()));

  it('gives the last one to one of two calls at once', async () => {
    const got = await Promise.all([takeTry(env(), one(person, 'a')), takeTry(env(), one(person, 'b'))]);
    expect(got.sort()).toEqual(['none', 'taken']);
    expect(used()).toBe(1);
  });

  it('gives one of many calls with the same id the answering, and says of an answered one that it is', async () => {
    const got = await Promise.all(Array.from({ length: 10 }, () => takeTry(env(), one(person, 'a'))));
    expect(got.filter((t) => t === 'taken')).toHaveLength(1);
    expect(got.filter((t) => t === 'running')).toHaveLength(9);
    await ends(one(person, 'a'), 'answered');
    await ends(one(person, 'a'), 'answered');
    expect(await takeTry(env(), one(person, 'a'))).toBe('answered');
    expect(used()).toBe(1);
  });

  it('gives back one whose answer never ended, after ten minutes', async () => {
    expect(await takeTry(env(), one(person, 'dead'))).toBe('taken');
    later('2026-12-30T12:09:00.000Z');
    expect(await takeTry(env(), { ...one(person, 'b'), now: '2026-12-30T12:09:00.000Z' })).toBe('none');
    later('2026-12-30T12:11:00.000Z');
    expect(await takeTry(env(), { ...one(person, 'dead'), now: '2026-12-30T12:11:00.000Z' })).toBe('taken');
    expect(used()).toBe(1);
  });

  it('gives it back before a phone with none left is refused', async () => {
    const me = await phone();
    await takeTry(env(), one(me.person(), 'dead'));
    expect((await me.coach()).status).toBe(402);
    later('2026-12-30T12:11:00.000Z');
    expect((await me.coach()).status).toBe(501);
  });

  it('gives back what was lost before the clean-up of somebody else forgets it', async () => {
    await takeTry(env(), one(person, 'dead'));
    const other = await phone();
    later('2027-01-20T12:00:00.000Z');
    await ends({ ...one(other.person(), 'a'), now: '2027-01-20T12:00:00.000Z' }, 'failed');
    expect(used()).toBe(0);
    expect(db.rows('SELECT * FROM counted')).toEqual([]);
  });

  it.each(['refused', 'failed', 'safety'] as const)('gives it back when the answer ended as %s', async (outcome) => {
    await takeTry(env(), one(person, 'a'));
    await ends(one(person, 'a'), outcome);
    await ends(one(person, 'a'), outcome);
    expect(used()).toBe(0);
    expect(await takeTry(env(), one(person, 'b'))).toBe('taken');
  });

  it('gives back the try of the run that ended, not of the one that took the same id after it', async () => {
    const [first, second] = [NOW, '2026-12-30T12:11:00.000Z'];
    expect(await takeTry(env(), { ...one(person, 'a'), now: first })).toBe('taken');
    expect(await takeTry(env(), { ...one(person, 'a'), now: second })).toBe('taken');
    const failed = (takenAt: string) =>
      countAnswer(env(), { ...one(person, 'a'), now: '2026-12-30T12:12:00.000Z', takenAt, outcome: 'failed' });
    await failed(first);
    expect(used()).toBe(1);
    expect(await takeTry(env(), { ...one(person, 'b'), now: '2026-12-30T12:12:00.000Z' })).toBe('none');
    await failed(second);
    expect(used()).toBe(0);
  });

  it('counts an id once when the run that was given up answers after all, however the second one ends', async () => {
    const [first, second] = [NOW, '2026-12-30T12:11:00.000Z'];
    for (const now of [first, second]) await takeTry(env(), { ...one(person, 'a'), now });
    await countAnswer(env(), { ...one(person, 'a'), now: second, takenAt: first, outcome: 'answered' });
    await countAnswer(env(), { ...one(person, 'a'), now: second, takenAt: second, outcome: 'failed' });
    expect(used()).toBe(1);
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
    for (const id of ['a', 'b']) expect(await takeTry(env(), one(me.person(), id))).toBe('taken');
    expect(await takeTry(env(), one(me.person(), 'c'))).toBe('none');
    expect(await me.coach()).toMatchObject({
      status: 429,
      body: { error: 'cap_reached', resetsAt: '2026-12-31T00:00:00.000Z' },
    });
    later('2026-12-31T00:00:00.000Z');
    expect((await me.coach()).status).toBe(501);
  });

  it('gets back what was taken today for answers that never ended, and only of that day', async () => {
    const at = (now: string, id: string) => takeTry(env(), { ...one(me.person(), id), now });
    const days = () => db.rows("SELECT period, used FROM usage WHERE what = 'coach' ORDER BY period");
    for (const id of ['a', 'b']) expect(await at('2026-12-30T23:55:00.000Z', id)).toBe('taken');
    expect(await at('2026-12-30T23:56:00.000Z', 'c')).toBe('none');
    // The next day has its own, and what was lost the day before does not count for it.
    expect(await at('2026-12-31T00:01:00.000Z', 'd')).toBe('taken');
    expect(await at('2026-12-31T00:06:00.000Z', 'e')).toBe('taken');
    expect(days()).toEqual([
      { period: '2026-12-30', used: 0 },
      { period: '2026-12-31', used: 2 },
    ]);
    expect(await at('2026-12-31T00:12:00.000Z', 'f')).toBe('taken');
  });

  it.each(['refused', 'failed', 'safety'] as const)('pays nothing of the day for an answer that ended as %s', async (outcome) => {
    for (const id of ['a', 'b']) await takeTry(env(), one(me.person(), id));
    await ends(one(me.person(), 'b'), outcome);
    expect(await takeTry(env(), one(me.person(), 'c'))).toBe('taken');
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

describe('a message sent again because its answer was lost, to a route that is built', () => {
  const turn = (turnId: string) => ({
    turnId,
    text: 'What should I do today?',
    image: null,
    origin: 'typed',
    about: null,
    now: { at: NOW, day: '2026-12-30', clock: '12:00', zone: 'UTC' },
    profile: 'Adult, 170 cm, 70 kg. Rows and climbs.',
    today: null,
    week: null,
    history: [],
    summary: null,
    memories: [],
    prefs: { ...DEFAULT_COACH, enabled: true },
  });
  const photo = (photoId: string) => ({
    photoId,
    image: { type: 'image/jpeg', base64: '/9j/4AAQSkZJRg==' },
    takenAt: NOW,
    localHour: 12,
  });
  const send = async (me: Phone, id: string, what: Try['what'] = 'coach') => {
    const request = new Request(`https://telic.test${what === 'coach' ? '/v1/coach/turns' : '/v1/foods/photo'}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${me.token}` },
      body: JSON.stringify(what === 'coach' ? turn(id) : photo(id)),
    });
    const ok = async () => new Response(null, { status: 200 });
    const built = { 'POST /v1/coach/turns': ok, 'POST /v1/foods/photo': ok };
    return (await answer(built, request, env() as unknown as Env, new Date().toISOString())).status;
  };

  it('reaches the route with the last try or the cap used, and a new one does not', async () => {
    const me = await phone();
    await ends(one(me.person(), 'a'), 'answered');
    expect(await send(me, 'a')).toBe(200);
    expect(await send(me, 'b')).toBe(402);
    later('2026-12-31T12:00:01.000Z');
    expect(await send(me, 'a')).toBe(402);

    const payer = await phone();
    await buys(payer.person());
    for (const id of ['a', 'b']) await takeTry(env(), { ...one(payer.person(), id), now: new Date().toISOString() });
    expect(await send(payer, 'b')).toBe(200);
    expect(await send(payer, 'c')).toBe(429);
  });

  it('is let through for nobody else, whoever sends that id', async () => {
    const [me, stranger] = [await phone(), await phone()];
    await ends(one(me.person(), 'mine'), 'answered');
    await ends(one(stranger.person(), 'theirs'), 'answered');
    expect(await send(me, 'mine')).toBe(200);
    expect(await send(stranger, 'mine')).toBe(402);
  });

  it('is also a photo, by its own id', async () => {
    const me = await phone();
    await ends(one(me.person(), 'a', 'photo'), 'answered');
    expect(await send(me, 'a', 'photo')).toBe(200);
    expect(await send(me, 'b', 'photo')).toBe(402);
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

describe('RevenueCat that does not answer in time', () => {
  /** A second is ten milliseconds here. A question ends only when we give it up. */
  const hangs = () => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    jest.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => real(ms / 100));
    const before = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = ((input: RequestInfo, init?: RequestInit) => {
      if (!String(input).includes('revenuecat')) return before(input, init);
      if (init?.signal?.aborted) return Promise.reject(new Error('Given up'));
      asked.push(String(input));
      return new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(new Error('Given up'))));
    }) as typeof fetch;
    return asked;
  };
  afterEach(() => jest.restoreAllMocks());
  /** The account of 30 phones, whose plan was found under the first of them. */
  const many = async () => {
    const me = await phone();
    await buys(me.person());
    await me.signIn('sub-a');
    for (let n = 0; n < 29; n += 1)
      db.rows('INSERT INTO purchase_ids (customer_id, person_id, added_at) VALUES (?, ?, ?)', `old-${n}`, me.person(), NOW);
    return me;
  };

  it('is given up as a whole before the app gives up on us, and the last answer stands', async () => {
    const me = await many();
    const asked = hangs();
    expect((await call('POST', '/v1/plan/refresh', me.token)).status).toBe(502);
    // Two rounds of six in 6 seconds. All five would take 15.
    expect(asked.length).toBeGreaterThan(6);
    expect(asked.length).toBeLessThanOrEqual(12);
    expect(await me.me()).toMatchObject({ plan: 'pro' });
  });

  it('holds up a paid part once, not at every step, and the last answer opens it', async () => {
    const me = await many();
    later('2028-01-01T12:00:00.000Z');
    const asked = hangs();
    expect((await me.coach()).status).toBe(501);
    expect(await takeTry(env(), { ...one(me.person(), 'a'), now: '2028-01-01T12:00:00.000Z' })).toBe('taken');
    expect(asked.length).toBeLessThanOrEqual(12);
  });

  it('holds up a refusal no longer than that either', async () => {
    const me = await many();
    await ends(one(me.person(), 'a'), 'answered');
    db.rows("UPDATE usage SET used = 5, period = 'taste'");
    later('2028-03-01T12:00:00.000Z');
    const asked = hangs();
    expect((await me.coach()).status).toBe(402);
    expect(asked.length).toBeLessThanOrEqual(12);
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

  /** Something happens while RevenueCat is being asked for the first time. */
  const during = (act: () => Promise<unknown>) => {
    const real = revenueCat.answer.bind(revenueCat);
    let done = false;
    revenueCat.answer = async (request) => {
      const said = await real(request);
      if (!done) {
        done = true;
        await act();
      }
      return said;
    };
  };

  it.each(['a message', 'the app'])('loses no purchase when it happens while %s has us ask', async (who) => {
    const first = await phone();
    await first.signIn('sub-a');
    const account = first.person();
    const me = await phone();
    const nameless = me.person();
    revenueCat.knows(nameless, YEARLY);
    during(() => me.signIn('sub-a'));
    if (who === 'the app') expect((await call('POST', '/v1/plan/refresh', me.token)).body).toMatchObject({ plan: 'pro' });
    else expect((await tell(message('INITIAL_PURCHASE', nameless, YEARLY))).status).toBe(200);
    expect(db.rows('SELECT person_id, plan, customer_id FROM entitlements')).toEqual([
      { person_id: account, plan: 'pro', customer_id: nameless },
    ]);
  });

  /** Phone 1 of an account that has never paid, and a phone nobody has signed in on, which has the yearly plan. */
  const twoPhones = async () => {
    const [first, me] = [await phone(), await phone()];
    await first.signIn('sub-a');
    await ends(one(first.person(), 'a'), 'answered');
    await buys(me.person());
    return { first, me, account: first.person(), nameless: me.person() };
  };
  const PAID = { plan: 'pro', productId: 'pro_yearly', founder: true };
  const withAnOffer = () => (vars.PLAN_LIMITS = JSON.stringify({ ...LIMITS, foundingEndsAt: '2027-03-01T00:00:00.000Z' }));

  it('keeps the plan it brings while the account is being asked about', async () => {
    const { first, me, nameless } = await twoPhones();
    later('2026-12-30T12:00:05.000Z');
    during(() => me.signIn('sub-a'));
    expect((await call('POST', '/v1/plan/refresh', first.token)).body).toMatchObject({ plan: 'pro' });
    expect(revenueCat.asked).toContain(nameless);
    later('2026-12-30T18:00:05.000Z');
    expect(await first.me()).toMatchObject({ plan: 'pro' });
    expect((await first.coach()).status).toBe(501);
  });

  /**
   * Runs `act` again and again, on new phones, with `me` signing in just before its first call to the database, then
   * before its second, and so on until it has ended before that.
   */
  const atEveryMoment = async (
    act: (two: Awaited<ReturnType<typeof twoPhones>>) => Promise<unknown>,
    check: (two: Awaited<ReturnType<typeof twoPhones>>, at: number) => Promise<unknown>,
    prepare: (account: string) => Promise<unknown> = async () => {},
  ) => {
    for (let at = 0; ; at += 1) {
      db = emptyD1();
      later(NOW);
      const two = await twoPhones();
      await prepare(two.account);
      later('2026-12-30T13:00:00.000Z');
      const real = db;
      let joined = false;
      const { through } = interrupted(real, at, async () => {
        db = real;
        joined = (await two.me.signIn('sub-a')).status === 200;
        db = through;
      });
      db = through;
      await act(two);
      db = real;
      if (!joined) return at;
      await check(two, at);
    }
  };

  /** What has the server ask about the account, and what the account had before. */
  const ASKS: [string, Purchase | null, (first: Phone, account: string) => Promise<unknown>][] = [
    ['the app after a purchase', null, (first) => call('POST', '/v1/plan/refresh', first.token)],
    ['a message', null, (_, account) => tell(message('EXPIRATION', account, YEARLY))],
    ['a paid part', null, (first) => first.coach()],
    ['GET /v1/me', { product: 'pro_monthly', until: '2026-12-30T12:30:00.000Z' }, (first) => first.me()],
    [
      'the app, with a plan of its own that ends sooner',
      { product: 'pro_monthly', until: '2027-01-30T12:00:00.000Z' },
      (first) => call('POST', '/v1/plan/refresh', first.token),
    ],
  ];
  it.each(ASKS)('keeps it at whatever moment it happens, when we are asked by %s', async (_, had, asks) => {
    withAnOffer();
    const moments = await atEveryMoment(
      ({ first, account }) => asks(first, account),
      async ({ first }, at) => {
        later('2026-12-30T18:00:00.000Z');
        expect({ at, ...(await first.me()) }).toMatchObject({ at, ...PAID });
      },
      async (account) => had && buys(account, had),
    );
    expect(moments).toBeGreaterThan(4);
  });

  it('asks again only a few times when more and more phones join, and then the last answer stands', async () => {
    const { first, me } = await twoPhones();
    await me.signIn('sub-a');
    const real = revenueCat.answer.bind(revenueCat);
    // Everything bought is gone, and an answer that knew of every id would say so.
    revenueCat.knows(revenueCat.asked[0] ?? '', null);
    revenueCat.answer = async (request) => {
      const said = await real(request);
      if (revenueCat.asked.length < 60) await (await phone()).signIn('sub-a');
      return said;
    };
    expect((await call('POST', '/v1/plan/refresh', first.token)).status).toBe(502);
    expect(revenueCat.asked.length).toBeLessThan(60);
    expect(db.rows("SELECT count(*) AS n FROM entitlements WHERE plan = 'pro'")).toEqual([{ n: 1 }]);
  });

  it('answers GET /v1/me for the account when it happens meanwhile', async () => {
    const { first, me, account } = await twoPhones();
    await buys(me.person(), { ...YEARLY, until: '2026-12-30T12:30:00.000Z' });
    revenueCat.knows(account, YEARLY);
    later('2026-12-30T13:00:00.000Z');
    during(() => me.signIn('sub-a'));
    expect(await me.me()).toMatchObject({ signedIn: true, plan: 'pro', consents: [{ kind: 'coach' }, { kind: 'food_photo' }] });
    expect(me.person()).toBe(first.person());
  });

  it('tells which plan comes next, also when it happens while the message is handled', async () => {
    const changes = { type: 'PRODUCT_CHANGE', new_product_id: 'pro_monthly' };
    const moments = await atEveryMoment(
      ({ nameless }) => tell(message('INITIAL_PURCHASE', nameless, YEARLY, changes)),
      async ({ first }, at) =>
        expect({ at, ...(await first.me()) }).toMatchObject({ at, plan: 'pro', nextProductId: 'pro_monthly' }),
    );
    expect(moments).toBeGreaterThan(4);
  });

  it('takes no better plan away for a lesser one when the id of the better one does not answer', async () => {
    const { first, me, account, nameless } = await twoPhones();
    await me.signIn('sub-a');
    revenueCat.knows(account, { product: 'pro_monthly', until: '2027-01-30T12:00:00.000Z' });
    const before = revenueCat.answer.bind(revenueCat);
    revenueCat.answer = async (request) =>
      request.url.endsWith(nameless) ? new Response(null, { status: 500 }) : before(request);
    expect((await call('POST', '/v1/plan/refresh', first.token)).status).toBe(502);
    expect(await first.me()).toMatchObject({ productId: 'pro_yearly' });
    // One that ends later is good news, whoever else is silent.
    revenueCat.knows(account, { ...YEARLY, product: 'pro_monthly', until: '2028-12-30T12:00:00.000Z' });
    expect((await call('POST', '/v1/plan/refresh', first.token)).body).toMatchObject({ productId: 'pro_monthly' });
  });

  /** RevenueCat removes customers too, and a question about one it does not have makes it again. */
  const removing = (meanwhile: () => Promise<unknown> = async () => {}) => {
    const customers = new Set<string>();
    const real = revenueCat.answer.bind(revenueCat);
    revenueCat.answer = async (request) => {
      const id = new URL(request.url).pathname.split('/').pop() ?? '';
      if (request.method === 'DELETE') {
        await meanwhile();
        return customers.delete(id) ? Response.json({ deleted: true }) : new Response(null, { status: 404 });
      }
      customers.add(id);
      return real(request);
    };
    return customers;
  };
  const deletes = (me: Phone) => {
    // Nobody signed in, so Apple has no part in it.
    db.rows('UPDATE people SET apple_sub = NULL WHERE id = ?', me.person());
    return call('DELETE', '/v1/me', me.token, { appleCode: null });
  };

  it('leaves nobody behind at RevenueCat when it happens while the account is deleted', async () => {
    const { first, me, account } = await twoPhones();
    let joined = false;
    const customers = removing(async () => {
      if (joined) return;
      joined = true;
      db.rows("UPDATE people SET apple_sub = 'sub-a' WHERE id = ?", account);
      await me.signIn('sub-a');
    });
    for (const p of [first, me]) await call('POST', '/v1/plan/refresh', p.token);
    expect(customers.size).toBe(2);
    expect((await deletes(first)).status).toBe(204);
    expect(joined).toBe(true);
    expect([...customers]).toEqual([]);
    expect(db.rows('SELECT id FROM people')).toEqual([]);
  });

  it('a question that ends after the account was deleted leaves no customer behind', async () => {
    const me = await phone();
    const customers = removing();
    const real = revenueCat.answer.bind(revenueCat);
    revenueCat.answer = async (request) => {
      // The question is on its way while the account goes.
      if (request.method === 'GET') await deletes(me);
      return real(request);
    };
    await tell(message('EXPIRATION', me.person(), YEARLY));
    expect(revenueCat.asked).toHaveLength(1);
    expect([...customers]).toEqual([]);
    expect(db.rows('SELECT * FROM entitlements')).toEqual([]);
  });

  it('keeps of the two plans the one that ends later, whichever side it is on', async () => {
    const monthly: Purchase = { product: 'pro_monthly', until: '2027-01-30T12:00:00.000Z' };
    for (const [sub, had, brought] of [
      ['sub-a', YEARLY, monthly],
      ['sub-b', monthly, YEARLY],
    ] as const) {
      const first = await phone();
      await first.signIn(sub);
      await buys(first.person(), had);
      const me = await phone();
      await buys(me.person(), brought);
      await me.signIn(sub);
      expect(db.rows('SELECT product FROM entitlements WHERE person_id = ?', first.person())).toEqual([
        { product: 'pro_yearly' },
      ]);
    }
  });

  it('counts an answer that ends after it for the account', async () => {
    const first = await phone();
    await first.signIn('sub-a');
    const me = await phone();
    const nameless = me.person();
    await takeTry(env(), one(nameless, 'a'));
    await me.signIn('sub-a');
    await ends(one(nameless, 'a'), 'answered');
    expect((await call('GET', '/v1/plan', me.token)).body).toMatchObject({ messagesLeft: 0 });
    expect(db.rows('SELECT person_id, used FROM usage')).toEqual([{ person_id: first.person(), used: 1 }]);
    expect(db.rows('SELECT id FROM counted')).toEqual([{ id: 'coach:a' }]);
  });

  it('asks about a purchase also under the oldest of many ids', async () => {
    const first = await phone();
    await first.signIn('sub-a');
    for (let n = 0; n < 8; n += 1) {
      later(`2026-12-30T12:0${n}:00.000Z`);
      const me = await phone();
      // Bought on the first of them, and no message ever came.
      if (n === 0) revenueCat.knows(me.person(), YEARLY);
      await me.signIn('sub-a');
    }
    expect((await call('POST', '/v1/plan/refresh', first.token)).body).toMatchObject({ plan: 'pro' });
  });

  it('gives no try back when deleting stops half way', async () => {
    const me = await phone();
    await ends(one(me.person(), 'a'), 'answered');
    revenueCat.trouble = 'an error';
    expect((await call('DELETE', '/v1/me', me.token, { appleCode: null })).status).toBe(502);
    expect((await call('GET', '/v1/plan', me.token)).body).toMatchObject({ messagesLeft: 0 });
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

describe('two questions about one person', () => {
  let person: string;
  beforeEach(async () => (person = (await phone()).person()));

  it('asks about every id a message names, also when the first of them has a plan', async () => {
    const named = Array.from({ length: 8 }, (_, n) => `named-${n}`);
    revenueCat.knows('named-0', { product: 'pro_monthly', until: '2027-01-30T12:00:00.000Z' });
    revenueCat.knows('named-7', YEARLY);
    await refresh(env(), person, NOW, named);
    expect(db.rows('SELECT product, customer_id FROM entitlements')).toEqual([{ product: 'pro_yearly', customer_id: 'named-7' }]);
  });

  const plan = () => db.rows('SELECT plan FROM entitlements WHERE person_id = ?', person)[0]?.plan;

  it('keeps what the one asked later heard, also when the other ends last', async () => {
    const real = revenueCat.answer.bind(revenueCat);
    let open = () => {};
    let held: Promise<void> | null = new Promise((resolve) => (open = resolve));
    revenueCat.answer = async (request) => {
      const said = await real(request);
      const wait = held;
      held = null;
      await wait;
      return said;
    };
    const first = refresh(env(), person, NOW);
    while (held) await new Promise((resolve) => setImmediate(resolve));
    revenueCat.knows(person, YEARLY);
    later('2026-12-30T12:00:01.000Z');
    await refresh(env(), person, '2026-12-30T12:00:01.000Z');
    open();
    await first;
    expect(plan()).toBe('pro');
  });

  it('goes by when RevenueCat was asked, not by when the request came in', async () => {
    later('2026-12-30T12:00:01.000Z');
    await refresh(env(), person, '2026-12-30T12:00:01.000Z');
    revenueCat.knows(person, YEARLY);
    // Came in first, and asks only now.
    await refresh(env(), person, NOW);
    expect(plan()).toBe('pro');
  });
});

describe('a founding member', () => {
  const OVER = '2027-03-01T00:00:00.000Z';
  const END = '2027-12-30T12:00:00.000Z';
  const GRACE = '2028-01-15T12:00:00.000Z';
  const from = (boughtAt: string): Purchase => ({ product: 'pro_yearly', until: '2028-12-30T12:00:00.000Z', boughtAt });
  let me: Phone;
  beforeEach(async () => {
    vars.PLAN_LIMITS = JSON.stringify({ ...LIMITS, foundingEndsAt: OVER });
    me = await phone();
    await buys(me.person(), { ...YEARLY, boughtAt: NOW });
    expect(await me.me()).toMatchObject({ founder: true });
  });
  /** Nothing was heard since the last message. Then this is bought, and the server is told a minute later. */
  const after = async (bought: Purchase) => {
    later(new Date(Date.parse(bought.boughtAt ?? '') + 60_000).toISOString());
    await buys(me.person(), bought);
    return (await me.me()).founder;
  };

  it.each([
    ['at the end of the old year', END],
    ['a little before it, as Apple may', '2027-12-29T20:00:00.000Z'],
  ])('is one still when the plan renews %s', async (_, boughtAt) => {
    expect(await after(from(boughtAt))).toBe(true);
  });

  it.each([
    ['a second', '2027-12-30T12:00:01.000Z'],
    ['two days', '2028-01-01T12:00:00.000Z'],
    ['months', '2028-06-01T12:00:00.000Z'],
  ])('is none when the plan ended without a word and is bought again %s later', async (_, boughtAt) => {
    expect(await after(from(boughtAt))).toBe(false);
  });

  it.each([
    ['in the last second of the time Apple gives', GRACE, true],
    ['a second after it', '2028-01-15T12:00:01.000Z', false],
  ])('who did not pay in time, and pays %s: %s, %s', async (_, boughtAt, still) => {
    later('2027-12-30T12:05:00.000Z');
    const unpaid = { ...YEARLY, boughtAt: NOW, billingIssueAt: END, graceUntil: GRACE };
    revenueCat.knows(me.person(), unpaid);
    await tell(message('BILLING_ISSUE', me.person(), unpaid));
    expect(await me.me()).toMatchObject({ state: 'billing_retry', founder: true });
    expect(await after(from(boughtAt))).toBe(still);
  });

  it('is none after a refund we never heard of, when it is bought again', async () => {
    expect(await after({ ...from('2027-06-01T12:00:00.000Z'), until: '2028-06-01T12:00:00.000Z' })).toBe(false);
  });

  it('is one still in a later year when RevenueCat moves the purchase to the account, and Apple moves its last day', async () => {
    const nameless = me.person();
    const first = await phone();
    await first.signIn('sub-a');
    expect(await after(from(END))).toBe(true);
    await me.signIn('sub-a');
    later('2028-06-01T12:00:00.000Z');
    revenueCat.knows(nameless, null);
    await buys(first.person(), { ...from(END), until: '2029-01-20T12:00:00.000Z' });
    expect(await me.me()).toMatchObject({ founder: true, renewsAt: '2029-01-20T12:00:00.000Z' });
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
