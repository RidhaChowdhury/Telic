import type { Purchase } from './revenuecat';
import { message } from './revenuecat';
import { CLOSED, HOOK_SECRET, OPEN, PAID_ROUTES, PayingServer, type PayingPhone } from './server';

/** PAY-010. A changed app can send anything. Only what RevenueCat says about this person opens a paid part. */
const YEARLY: Purchase = { product: 'pro_yearly', until: '2027-12-30T17:55:00.000Z' };

let server: PayingServer;
/** Nothing bought, and no free try left. */
let phone: PayingPhone;

beforeEach(async () => {
  server = new PayingServer();
  phone = await server.phone();
  await server.useEveryTry(phone);
});
afterEach(() => server.close());

describe('an app that says it is paid', () => {
  it.each(PAID_ROUTES)('[PAY-010] %s without a plan is refused, and no model is called', async (route) => {
    expect((await server.paidParts(phone))[route]).toBe('plan_required');
    expect(server.others).toEqual([]);
  });

  it.each(PAID_ROUTES)('[PAY-010] %s with the claim in its body, its address and its headers is refused', async (route, what) => {
    const [method = '', path = ''] = route.split(' ');
    const claim = { plan: 'pro', state: 'active', entitlement: 'pro', pro: true };
    const answer = await server.call(
      method,
      `${path}?plan=pro&pro=1`,
      { ...server.body(what), ...claim },
      { Authorization: `Bearer ${phone.token}`, 'X-Telic-Plan': 'pro', 'X-Plan': 'pro', 'X-Entitlement': 'pro' },
    );
    expect(answer).toMatchObject({ status: 402, body: { error: 'plan_required' } });
    expect(server.others).toEqual([]);
  });

  it('[PAY-010] asking for a refresh with a claim in it opens nothing', async () => {
    await phone.send('POST', '/v1/plan/refresh', {
      plan: 'pro',
      productId: 'pro_yearly',
      customerInfo: { entitlements: ['pro'] },
    });
    expect(await server.me(phone)).toMatchObject({ plan: 'free', state: 'none', productId: null });
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] a refresh that names somebody who pays opens nothing', async () => {
    const payer = await server.phone();
    await server.buys(payer, YEARLY);
    const person = server.person(payer);
    await phone.send('POST', `/v1/plan/refresh?app_user_id=${person}`, {
      app_user_id: person,
      appUserId: person,
      personId: person,
    });
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] a purchase of something else does not open the paid parts', async () => {
    server.revenueCat.knows(server.person(phone), { ...YEARLY, entitlement: 'something_else' });
    await phone.send('POST', '/v1/plan/refresh');
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] the plan cannot be read or refreshed without a token', async () => {
    expect(await server.call('GET', '/v1/plan')).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
    expect(await server.call('POST', '/v1/plan/refresh')).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
  });
});

describe('a message that says somebody has paid', () => {
  const bought = () => message('INITIAL_PURCHASE', server.person(phone), YEARLY);
  const refused = { status: 401, body: { error: 'unauthorized' } };

  it.each([
    ['an empty secret', ''],
    ['the word Bearer alone', 'Bearer '],
    ['a wrong secret', 'Bearer not-the-secret'],
    ['the start of the secret', `Bearer ${HOOK_SECRET.slice(0, -1)}`],
    ['the secret and something after it', `Bearer ${HOOK_SECRET}x`],
  ])('[PAY-010] with %s is refused, and RevenueCat is not asked', async (_, authorization) => {
    expect(await server.tell(bought(), authorization)).toMatchObject(refused);
    expect(server.revenueCat.asked).toEqual([]);
  });

  it('[PAY-010] with the token of a phone is refused', async () => {
    expect(await server.tell(bought(), `Bearer ${phone.token}`)).toMatchObject(refused);
  });

  it('[PAY-010] without the header is refused', async () => {
    expect(await server.call('POST', '/v1/webhooks/revenuecat', bought())).toMatchObject(refused);
  });

  it.each(['', 'Bearer ', 'undefined', 'Bearer undefined'])(
    '[PAY-010] on a server where the secret was forgotten, "%s" is refused',
    async (authorization) => {
      server.settings = { ...server.settings, REVENUECAT_WEBHOOK_SECRET: undefined };
      expect(await server.tell(bought(), authorization)).toMatchObject(refused);
      expect(server.revenueCat.asked).toEqual([]);
    },
  );

  it('[PAY-010] with the right secret opens nothing when RevenueCat does not agree', async () => {
    expect(await server.tell(bought())).toEqual({ status: 200, body: { ok: true } });
    expect(await server.me(phone)).toMatchObject({ plan: 'free' });
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] about a person the server does not have is answered, and makes nobody', async () => {
    const people = server.db.rows('SELECT id FROM people');
    server.revenueCat.knows('nobody-here', YEARLY);
    expect((await server.tell(message('RENEWAL', 'nobody-here', YEARLY))).status).toBe(200);
    expect(server.db.rows('SELECT id FROM people')).toEqual(people);
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] that is not in the shape of RevenueCat is refused as a bad request', async () => {
    expect(await server.tell({ plan: 'pro' })).toMatchObject({ status: 400, body: { error: 'bad_request' } });
  });
});

/** The other half: a server that refuses everybody would pass everything above. */
describe('somebody who did pay', () => {
  it('[PAY-010] gets through once RevenueCat has told the server', async () => {
    await server.buys(phone, YEARLY);
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-010] gets through when the secret stands in the header alone, as it is pasted at RevenueCat', async () => {
    const person = server.person(phone);
    server.revenueCat.knows(person, YEARLY);
    expect((await server.tell(message('INITIAL_PURCHASE', person, YEARLY), HOOK_SECRET)).status).toBe(200);
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-010] gets through right after a refresh, before any message has come', async () => {
    server.revenueCat.knows(server.person(phone), YEARLY);
    const answer = await phone.send('POST', '/v1/plan/refresh');
    expect(answer).toMatchObject({ status: 200, body: { plan: 'pro', state: 'active' } });
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-010] is told what they have and when it renews', async () => {
    await server.buys(phone, YEARLY);
    expect(await server.me(phone)).toMatchObject({
      plan: 'pro',
      state: 'active',
      productId: 'pro_yearly',
      renewsAt: YEARLY.until,
      graceEndsAt: null,
      checkedAt: '2026-12-30T18:00:00.000Z',
    });
  });

  it('[PAY-010] opens nothing for another person', async () => {
    const other = await server.phone();
    await server.buys(other, YEARLY);
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] gets through on their second phone too', async () => {
    const first = await server.signedInPhone('000000.test');
    const second = await server.signedInPhone('000000.test');
    await server.useEveryTry(first);
    await server.buys(first, YEARLY);
    expect(await server.paidParts(second)).toEqual(OPEN);
  });
});

/** Signing in is offered after a purchase, and it can join the phone to a person who was there before. */
describe('a purchase made before signing in', () => {
  it('[PAY-010] goes along to the person this phone then belongs to', async () => {
    await server.useEveryTry(await server.signedInPhone('000000.test'));
    await server.buys(phone, YEARLY);
    await server.signIn(phone, '000000.test');
    expect(await server.me(phone)).toMatchObject({ plan: 'pro', productId: 'pro_yearly', renewsAt: YEARLY.until });
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-010] a phone without one does not take the plan away from the person it joins', async () => {
    await server.subscriber('000000.test', YEARLY);
    await phone.send('POST', '/v1/plan/refresh');
    await server.signIn(phone, '000000.test');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });
});
