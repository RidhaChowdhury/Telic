import type { Purchase } from './revenuecat';
import { clockAt, OPEN, PayingServer, type PayingPhone } from './server';

/**
 * PAY-014. Apple could not take the money on January 29 and tries for 16 more days. This is the server's part: paid
 * parts stay open, and the phone gets the state and the date it needs for its one line and its one notification.
 */
const UNTIL = '2027-01-29T18:00:00.000Z';
const GRACE = '2027-02-14T18:00:00.000Z';
const MONTHLY: Purchase = { product: 'pro_monthly', until: UNTIL };
const UNPAID: Purchase = { ...MONTHLY, billingIssueAt: UNTIL, graceUntil: GRACE };
const IN_GRACE = { plan: 'pro', state: 'billing_retry', productId: 'pro_monthly', graceEndsAt: GRACE };

let server: PayingServer;
let phone: PayingPhone;

/** RevenueCat sends both of these when a renewal fails. */
const renewalFails = async () => {
  clockAt('2027-01-29T18:05:00.000Z');
  await server.changes(phone, 'BILLING_ISSUE', UNPAID, { grace_period_expiration_at_ms: Date.parse(GRACE) });
  await server.changes(phone, 'CANCELLATION', UNPAID, { cancel_reason: 'BILLING_ERROR' });
};

beforeEach(async () => {
  server = new PayingServer();
  phone = await server.subscriber('000000.test', MONTHLY);
});
afterEach(() => server.close());

describe('a renewal failed and the grace time runs', () => {
  it.each([
    ['right after it failed', '2027-01-29T18:06:00.000Z'],
    ['5 days later, longer than an answer holds without RevenueCat', '2027-02-03T18:00:00.000Z'],
    ['in its last second', '2027-02-14T17:59:59.000Z'],
  ])('[PAY-014] every paid part is open %s', async (_, now) => {
    await renewalFails();
    clockAt(now);
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });

  it('[PAY-014] the phone is told that Apple could not renew it, and until when it stays on', async () => {
    await renewalFails();
    expect(await server.me(phone)).toMatchObject(IN_GRACE);
  });

  it('[PAY-014] each time Apple tries again and fails, the phone is told the same state and the same date', async () => {
    await renewalFails();
    clockAt('2027-02-05T18:05:00.000Z');
    await server.changes(phone, 'BILLING_ISSUE', UNPAID, { grace_period_expiration_at_ms: Date.parse(GRACE) });
    expect(await server.me(phone)).toMatchObject(IN_GRACE);
  });

  it('[PAY-014] the message was lost: the next paid request finds it in its grace time, and open', async () => {
    server.revenueCat.knows(server.person(phone), UNPAID);
    clockAt('2027-01-30T08:00:00.000Z');
    expect(await server.paidParts(phone)).toEqual(OPEN);
    expect(await server.me(phone)).toMatchObject(IN_GRACE);
  });

  it.each(['no connection', 'an error'] as const)(
    '[PAY-014] RevenueCat answers with %s: a refresh says so, and paid parts stay open',
    async (trouble) => {
      await renewalFails();
      clockAt('2027-02-10T18:00:00.000Z');
      server.revenueCat.trouble = trouble;
      expect(await phone.send('POST', '/v1/plan/refresh')).toMatchObject({ status: 502, body: { error: 'upstream' } });
      expect(await server.paidParts(phone)).toEqual(OPEN);
      expect(await server.me(phone)).toMatchObject(IN_GRACE);
    },
  );

  it('[PAY-014] paid after all: the plan is active again and nothing is left of the failure', async () => {
    await renewalFails();
    clockAt('2027-02-05T09:00:00.000Z');
    await server.changes(phone, 'RENEWAL', { ...MONTHLY, until: '2027-03-05T09:00:00.000Z' });
    expect(await server.me(phone)).toMatchObject({
      plan: 'pro',
      state: 'active',
      renewsAt: '2027-03-05T09:00:00.000Z',
      graceEndsAt: null,
    });
    expect(await server.paidParts(phone)).toEqual(OPEN);
  });
});
