import { format } from 'node:util';

import type { Purchase } from './revenuecat';
import { message, REVENUECAT_KEY } from './revenuecat';
import { clockAt, CLOSED, HOOK_SECRET, LIMITS, OPEN, PAID_ROUTES, PayingServer, type PayingPhone } from './server';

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

  /** RevenueCat goes on under the id it was bought with: signing in to us moves nothing there. */
  describe('is still theirs afterwards', () => {
    const MONTHLY: Purchase = { product: 'pro_monthly', until: '2027-01-30T17:55:00.000Z' };
    let boughtAs: string;

    beforeEach(async () => {
      await server.useEveryTry(await server.signedInPhone('000000.test'));
      boughtAs = server.person(phone);
      await server.buys(phone, MONTHLY);
      await server.signIn(phone, '000000.test');
    });

    it('[PAY-010] when the phone asks to look again', async () => {
      const answer = await phone.send('POST', '/v1/plan/refresh');
      expect(answer).toMatchObject({ status: 200, body: { plan: 'pro', state: 'active', renewsAt: MONTHLY.until } });
      expect(await server.paidParts(phone)).toEqual(OPEN);
    });

    it('[PAY-010] when it renews, and RevenueCat says so under the id it was bought with', async () => {
      const renewed = { ...MONTHLY, until: '2027-02-28T17:55:00.000Z' };
      clockAt('2027-01-30T17:50:00.000Z');
      await server.changesUnder(boughtAs, 'RENEWAL', renewed);
      clockAt('2027-02-10T18:00:00.000Z');
      expect(await server.me(phone)).toMatchObject({ plan: 'pro', state: 'active', renewsAt: renewed.until });
      expect(await server.paidParts(phone)).toEqual(OPEN);
    });

    it('[PAY-010] when it renews, and the message about it was lost', async () => {
      server.revenueCat.knows(boughtAs, { ...MONTHLY, until: '2027-02-28T17:55:00.000Z' });
      clockAt('2027-02-10T18:00:00.000Z');
      expect(await server.paidParts(phone)).toEqual(OPEN);
    });

    it('[PAY-004] until it is refunded under the id it was bought with: then every paid part closes', async () => {
      clockAt('2027-01-05T09:05:00.000Z');
      const refunded = { ...MONTHLY, refundedAt: '2027-01-05T09:00:00.000Z' };
      await server.changesUnder(boughtAs, 'CANCELLATION', refunded, { cancel_reason: 'CUSTOMER_SUPPORT' });
      expect(await server.paidParts(phone)).toEqual(CLOSED);
    });
  });

  it('[PAY-010] opens the paid parts when the server first hears of it after the sign in', async () => {
    await server.useEveryTry(await server.signedInPhone('000000.test'));
    server.revenueCat.knows(server.person(phone), YEARLY);
    await server.signIn(phone, '000000.test');
    await phone.send('POST', '/v1/plan/refresh');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-010] opens the paid parts for somebody whose own plan ended earlier', async () => {
    const before = await server.subscriber('000000.test', { ...YEARLY, until: '2027-01-29T18:00:00.000Z' });
    clockAt('2027-01-29T18:05:00.000Z');
    const ended = { ...YEARLY, until: '2027-01-29T18:00:00.000Z', cancelledAt: '2027-01-10T09:00:00.000Z' };
    await server.changes(before, 'EXPIRATION', ended, { expiration_reason: 'UNSUBSCRIBE' });
    clockAt('2027-03-01T09:00:00.000Z');
    const again: Purchase = { product: 'pro_monthly', until: '2027-04-01T08:55:00.000Z', boughtAt: '2027-03-01T08:55:00.000Z' };
    await server.buys(phone, again);
    await server.signIn(phone, '000000.test');
    expect(await server.me(phone)).toMatchObject({ plan: 'pro', state: 'active', productId: 'pro_monthly' });
    expect(await server.paidParts(phone)).toEqual(OPEN);
    await phone.send('POST', '/v1/plan/refresh');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-010] a phone without one does not take the plan away from the person it joins', async () => {
    await server.subscriber('000000.test', YEARLY);
    await phone.send('POST', '/v1/plan/refresh');
    await server.signIn(phone, '000000.test');
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });
});

describe('a phone that changes from the Apple ID of a payer to another one', () => {
  let payers: PayingPhone;

  beforeEach(async () => {
    payers = await server.signedInPhone('000000.test');
    phone = await server.subscriber('000000.test', YEARLY);
    await server.useEveryTry(await server.signedInPhone('000001.test'));
    await server.signIn(phone, '000001.test');
  });

  it('[PAY-010] opens nothing for the second person, also after it asked to look again', async () => {
    expect(await server.me(phone)).toMatchObject({ plan: 'free' });
    expect(await server.paidParts(phone)).toEqual(CLOSED);
    await phone.send('POST', '/v1/plan/refresh');
    expect(await server.paidParts(phone)).toEqual(CLOSED);
  });

  it('[PAY-010] leaves the plan with the first person, on their other phone', async () => {
    expect(await server.paidParts(payers)).toEqual(OPEN);
  });
});

describe('what goes out while the server finds out who has paid', () => {
  afterEach(() => jest.restoreAllMocks());

  /** ARCHITECTURE C17: RevenueCat sees an account id and purchases, and nothing else about anybody. */
  it('[PAY-010] RevenueCat is asked about the person id, and is sent nothing else', async () => {
    await server.buys(phone, YEARLY);
    await phone.send('POST', '/v1/plan/refresh');
    clockAt(YEARLY.until);
    await server.paidParts(phone);
    const question = { method: 'GET', url: `https://api.revenuecat.com/v1/subscribers/${server.person(phone)}`, body: '' };
    const sent = server.revenueCat.requests;
    expect(sent.length).toBeGreaterThan(0);
    expect(sent).toEqual(sent.map(() => question));
  });

  /** The rule of DATA-012, here for what only these addresses see: a message can carry an email address and the secret. */
  it('[PAY-010] the log holds no secret, no token and no email address, also when something goes wrong', async () => {
    const log: string[] = [];
    for (const level of ['debug', 'log', 'info', 'warn', 'error'] as const)
      jest.spyOn(console, level).mockImplementation((...said: unknown[]) => void log.push(format(...said)));
    const email = 'somebody@telic.test';
    const told = message('INITIAL_PURCHASE', server.person(phone), YEARLY, {
      subscriber_attributes: { $email: { value: email, updated_at_ms: Date.now() } },
    });
    server.revenueCat.knows(server.person(phone), YEARLY);
    server.revenueCat.trouble = 'an error';
    await server.tell(told);
    server.revenueCat.trouble = 'no connection';
    await server.tell(told);
    await phone.send('POST', '/v1/plan/refresh');
    server.revenueCat.trouble = null;
    await server.tell({ ...told, event: { ...told.event, id: undefined } });
    await server.tell(told, `Bearer ${HOOK_SECRET}x`);
    expect((await server.tell(told)).status).toBe(200);
    const secrets = [email, HOOK_SECRET, REVENUECAT_KEY, phone.token];
    expect(log.filter((line) => secrets.some((secret) => line.includes(secret)))).toEqual([]);
  });
});

/** docs/ENV_SETUP.md: with a zero or a missing field the server refuses paid calls, so a forgotten value costs nothing. */
describe('a server where a limit was forgotten refuses also somebody who pays, and calls no model', () => {
  beforeEach(() => server.buys(phone, YEARLY));

  const both = ['coach', 'photo'] as const;
  const FORGOTTEN: [string, string | undefined, readonly ('coach' | 'photo')[]][] = [
    ['all of PLAN_LIMITS', undefined, both],
    ...(
      [
        ['messagesADay', ['coach']],
        ['photosADay', ['photo']],
        ['stopADayMicroUsd', both],
      ] as const
    ).flatMap(([field, stops]): [string, string, readonly ('coach' | 'photo')[]][] => [
      [`${field}, left out`, JSON.stringify({ ...LIMITS, [field]: undefined }), stops],
      [`${field}, still zero`, JSON.stringify({ ...LIMITS, [field]: 0 }), stops],
    ]),
  ];

  it.each(FORGOTTEN)('[PAY-010] %s', async (_, limits, stops) => {
    server.settings = { ...server.settings, PLAN_LIMITS: limits };
    for (const what of stops) expect(await server.isOpen(phone, what)).not.toBe('open');
    expect(server.others).toEqual([]);
  });
});
