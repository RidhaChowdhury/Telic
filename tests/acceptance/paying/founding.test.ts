import type { Purchase } from './revenuecat';
import { clockAt, LIMITS, PayingServer, type PayingPhone } from './server';

/**
 * PAY-012, the server's half: until when the price lock is on offer, and who has it. The rule is point 8 of section 5 in
 * docs/specs/paywall.md. The two products, their prices and the line on the sheet are the phone's half.
 */
const OVER = LIMITS.foundingEndsAt;
const LAST_SECOND = '2027-02-28T23:59:59.000Z';
const YEARLY: Purchase = { product: 'pro_yearly', until: '2027-12-30T17:55:00.000Z' };
const MONTHLY: Purchase = { product: 'pro_monthly', until: '2027-01-30T17:55:00.000Z' };

let server: PayingServer;
let phone: PayingPhone;

beforeEach(async () => {
  server = new PayingServer();
  phone = await server.phone();
});
afterEach(() => server.close());

describe('until when the lock is on offer', () => {
  const offeredUntil = async () => (await server.offer(phone)).foundingEndsAt;

  it.each(['2026-12-30T18:00:00.000Z', LAST_SECOND])('[PAY-012] at %s the phone is given the day it ends', async (now) => {
    clockAt(now);
    expect(await offeredUntil()).toBe(OVER);
  });

  it.each([OVER, '2027-06-01T09:00:00.000Z'])('[PAY-012] at %s it is over, and the phone is given no day', async (now) => {
    clockAt(now);
    expect(await offeredUntil()).toBeNull();
  });

  it('[PAY-012] while no day is set there is no offer', async () => {
    server.settings = { ...server.settings, PLAN_LIMITS: JSON.stringify({ ...LIMITS, foundingEndsAt: null }) };
    expect(await offeredUntil()).toBeNull();
  });
});

describe('who is a founding member', () => {
  const isFounder = async () => (await server.me(phone)).founder;
  const yearlyFrom = (boughtAt: string): Purchase => ({ product: 'pro_yearly', until: '2028-02-28T18:00:00.000Z', boughtAt });

  it('[PAY-012] somebody who bought the yearly plan while it was on offer', async () => {
    await server.buys(phone, YEARLY);
    expect(await isFounder()).toBe(true);
  });

  it('[PAY-012] somebody who bought it in the last second, also when the server hears of it a day later', async () => {
    clockAt('2027-03-02T00:00:00.000Z');
    await server.buys(phone, yearlyFrom(LAST_SECOND));
    expect(await isFounder()).toBe(true);
  });

  it('[PAY-012] not somebody who bought the yearly plan at the moment it was over', async () => {
    clockAt('2027-03-01T00:01:00.000Z');
    await server.buys(phone, yearlyFrom(OVER));
    expect(await isFounder()).toBe(false);
  });

  it('[PAY-012] not somebody with the monthly plan, bought while it was on offer', async () => {
    await server.buys(phone, MONTHLY);
    expect(await isFounder()).toBe(false);
  });

  it('[PAY-012] somebody who changed from monthly to yearly while it was on offer', async () => {
    await server.buys(phone, MONTHLY);
    const changed = { ...YEARLY, until: '2028-01-30T17:55:00.000Z', boughtAt: MONTHLY.until };
    clockAt('2027-01-30T18:00:00.000Z');
    await server.changes(phone, 'RENEWAL', changed);
    expect(await isFounder()).toBe(true);
  });

  it('[PAY-012] not somebody who bought monthly while it was on offer and changed to yearly after it', async () => {
    await server.buys(phone, { ...MONTHLY, until: '2027-03-30T17:55:00.000Z' });
    clockAt('2027-03-30T18:00:00.000Z');
    const changed = { ...yearlyFrom('2027-03-30T17:55:00.000Z'), firstBoughtAt: '2026-12-30T17:55:00.000Z' };
    await server.changes(phone, 'RENEWAL', changed);
    expect(await isFounder()).toBe(false);
  });

  it('[PAY-012] still after the yearly plan has renewed, long after the offer', async () => {
    await server.buys(phone, YEARLY);
    clockAt('2027-12-30T18:00:00.000Z');
    const renewed = { ...YEARLY, until: '2028-12-30T17:55:00.000Z', boughtAt: YEARLY.until };
    await server.changes(phone, 'RENEWAL', { ...renewed, firstBoughtAt: '2026-12-30T17:55:00.000Z' });
    expect(await isFounder()).toBe(true);
  });

  it('[PAY-012] still while a renewal failed and the grace time runs', async () => {
    await server.buys(phone, YEARLY);
    clockAt('2027-12-31T18:00:00.000Z');
    const unpaid = { ...YEARLY, billingIssueAt: YEARLY.until, graceUntil: '2028-01-15T17:55:00.000Z' };
    await server.changes(phone, 'BILLING_ISSUE', unpaid);
    expect(await isFounder()).toBe(true);
  });

  describe('once their yearly plan has ended', () => {
    beforeEach(async () => {
      await server.buys(phone, YEARLY);
      clockAt('2027-12-30T18:00:00.000Z');
      const cancelled = { ...YEARLY, cancelledAt: '2027-12-01T09:00:00.000Z' };
      await server.changes(phone, 'EXPIRATION', cancelled, { expiration_reason: 'UNSUBSCRIBE' });
    });

    it('[PAY-012] not any more', async () => {
      expect(await isFounder()).toBe(false);
    });

    it('[PAY-012] and not again when they come back after the offer', async () => {
      clockAt('2028-02-01T09:00:00.000Z');
      const back = { ...YEARLY, until: '2029-02-01T08:55:00.000Z', boughtAt: '2028-02-01T08:55:00.000Z' };
      await server.buys(phone, { ...back, firstBoughtAt: '2026-12-30T17:55:00.000Z' });
      expect(await isFounder()).toBe(false);
    });
  });
});
