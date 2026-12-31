import { drink } from '../data/app';

import { PRICES } from './app-store';
import { closeServers, allOf, somebody, subscriber, type Scene } from './phone';
import type { MessageType, Purchase } from './revenuecat';
import { CLOSED, clockAt, OPEN } from './server';

/**
 * PAY-015, and the phone's half of PAY-004 and PAY-014: Settings, Your plan, from bought to ended. The monthly plan here
 * was bought on December 30, 2026 and runs until January 30, 2027.
 */
const UNTIL = '2027-01-30T18:00:00.000Z';
const MONTHLY: Purchase = { product: 'pro_monthly', until: UNTIL, boughtAt: '2026-12-30T18:00:00.000Z' };

let scene: Scene;
afterEach(closeServers);

/** Our server heard it from RevenueCat, and then Telic is opened on Your plan. */
const laterOn = async (now: string, type: MessageType, bought: Purchase, more?: Record<string, unknown>) => {
  const { server, phone } = scene;
  clockAt(now);
  await server.changes(phone.person, type, bought, more);
  await phone.telic.openYourPlan();
};
const cancelled = () =>
  laterOn(
    '2027-01-10T09:00:00.000Z',
    'CANCELLATION',
    { ...MONTHLY, cancelledAt: '2027-01-10T08:59:00.000Z' },
    { cancel_reason: 'UNSUBSCRIBE' },
  );

describe('somebody who pays', () => {
  beforeEach(async () => {
    scene = await subscriber('monthly');
    await scene.phone.telic.openYourPlan();
  });

  it('[PAY-015] sees the plan, the day it renews and the amount, as the App Store writes it', () => {
    const all = allOf(scene.phone.yourPlan);
    expect(all).toMatch(/monthly/i);
    expect(all).toMatch(/Jan(uary)? 30/);
    expect(all).toContain(PRICES.monthly);
    expect(all).not.toContain(PRICES.yearly);
  });

  it('[PAY-015] Manage or cancel opens Apple’s own page with the one tap', async () => {
    expect(scene.phone.yourPlan.buttons).toContain('Manage or cancel');
    await scene.phone.telic.managePlan();
    expect(scene.store.managed).toBe(1);
  });

  it('[PAY-015] nothing tries to stop them, before or after: no question, no offer, no sheet', async () => {
    const { phone } = scene;
    const before = phone.yourPlan;
    await phone.telic.managePlan();
    expect(phone.yourPlan).toEqual(before);
    await cancelled();
    expect(allOf(phone.yourPlan)).not.toMatch(/\?|\bsure\b|\bwhy\b|sorry|\boffer|\bmiss\b|discount|%/i);
    expect(phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-015] without signal it still has the plan and the day, and makes up no amount', async () => {
    const { phone } = scene;
    phone.signal = 'no connection';
    await phone.open();
    await phone.telic.openYourPlan();
    const all = allOf(phone.yourPlan);
    expect(all).toMatch(/monthly/i);
    expect(all).toMatch(/Jan(uary)? 30/);
    expect(all).not.toMatch(/undefined|null|NaN/);
  });

  it('[PAY-015] after cancelling, it says until when Pro runs and that the log stays, and everything works until then', async () => {
    const { phone, server } = scene;
    await cancelled();
    expect(phone.yourPlan.said).toMatch(/^Pro ends Jan(uary)? 30(, 2027)?\. Your log stays\.$/);
    expect(phone.locked).toEqual([]);
    clockAt('2027-01-30T17:59:00.000Z');
    await phone.telic.checkPlan();
    expect(phone.locked).toEqual([]);
    expect(await server.paidParts(phone.person)).toEqual(OPEN);
  });

  it('[PAY-015] renewal turned on again: nothing says any more that it ends', async () => {
    await cancelled();
    await laterOn('2027-01-11T09:00:00.000Z', 'RENEWAL', MONTHLY);
    expect(scene.phone.yourPlan.said).toBe('');
    expect(allOf(scene.phone.yourPlan)).toMatch(/Jan(uary)? 30/);
  });

  it('[PAY-014] a renewal that failed: one line says until when Pro stays on and where to fix it, and nothing is locked', async () => {
    const grace = '2027-02-15T18:00:00.000Z';
    await laterOn('2027-01-30T18:05:00.000Z', 'BILLING_ISSUE', { ...MONTHLY, billingIssueAt: UNTIL, graceUntil: grace });
    const { phone } = scene;
    expect(phone.yourPlan.said).toMatch(/^Apple could not renew your plan\. Pro stays on until Feb(ruary)? 15\b/);
    expect(phone.yourPlan.buttons).toContain('Fix in Apple account');
    expect(phone.locked).toEqual([]);
  });
});

const REFUND = '2027-01-05T09:00:00.000Z';
const ENDS: [string, string, MessageType, Purchase, Record<string, unknown>][] = [
  [
    'ran out after they cancelled',
    '2027-01-30T18:05:00.000Z',
    'EXPIRATION',
    { ...MONTHLY, cancelledAt: '2027-01-10T09:00:00.000Z' },
    { expiration_reason: 'UNSUBSCRIBE' },
  ],
  [
    'was refunded',
    REFUND,
    'CANCELLATION',
    { ...MONTHLY, until: REFUND, refundedAt: REFUND },
    { cancel_reason: 'CUSTOMER_SUPPORT' },
  ],
  [
    'was not paid by the end of its grace time',
    '2027-02-15T18:05:00.000Z',
    'EXPIRATION',
    { ...MONTHLY, billingIssueAt: UNTIL, graceUntil: '2027-02-15T18:00:00.000Z' },
    { expiration_reason: 'BILLING_ERROR' },
  ],
];

describe('a plan that ended', () => {
  beforeEach(async () => {
    scene = await subscriber('monthly');
  });

  it.each(ENDS)('[PAY-004] it %s: paid parts are locked, on the phone and on the server', async (_, now, type, bought, more) => {
    const { phone, server } = scene;
    await laterOn(now, type, bought, more);
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(await server.paidParts(phone.person)).toEqual(CLOSED);
  });

  it.each(ENDS)('[PAY-004] it %s: the same words, no blame, and the way back', async (_, now, type, bought, more) => {
    const { phone } = scene;
    await laterOn(now, type, bought, more);
    expect(phone.yourPlan.said).toBe('Pro has ended. Everything you logged is still here.');
    expect(phone.yourPlan.buttons).toEqual(expect.arrayContaining(['See Telic Pro', 'Restore purchase']));
    expect(allOf(phone.yourPlan)).not.toMatch(/refund|sorry|miss you|lost/i);
  });

  it.each(ENDS)(
    '[PAY-004] it %s: the phone has everything they logged, and logging goes on',
    async (_, now, type, bought, more) => {
      const { phone } = scene;
      await phone.does(drink('before', '2026-12-30T17:00:00.000Z'));
      const before = phone.records();
      await laterOn(now, type, bought, more);
      await phone.open();
      expect(phone.records()).toEqual(before);
      await phone.does(drink('after', '2027-03-01T09:00:00.000Z'));
      expect(phone.records('water').map((r) => r.id)).toEqual(['after', 'before']);
    },
  );

  it('[PAY-004] the phone asks our server to delete nothing', async () => {
    const [, now, type, bought, more] = ENDS[0]!;
    await laterOn(now, type, bought, more);
    await scene.phone.open();
    expect(scene.phone.asked.filter((call) => call.startsWith('DELETE'))).toEqual([]);
  });

  it('[PAY-004] they can buy it again, and it opens again', async () => {
    const [, now, type, bought, more] = ENDS[0]!;
    await laterOn(now, type, bought, more);
    const { phone, store } = scene;
    await phone.telic.openSubscribe('settings');
    await phone.telic.buy();
    expect(store.charged).toEqual(['monthly', 'yearly']);
    expect(phone.locked).toEqual([]);
  });
});

describe('somebody who never paid', () => {
  beforeEach(async () => {
    scene = await somebody({ tries: 'none left' });
    await scene.phone.telic.openYourPlan();
  });

  it('[PAY-015] sees that they are on the free plan, with the way to Pro and to Restore, and nothing to manage', () => {
    const { rows, buttons } = scene.phone.yourPlan;
    expect(rows.join(' | ')).toMatch(/\bFree\b/);
    expect(buttons).toEqual(expect.arrayContaining(['See Telic Pro', 'Restore purchase']));
    expect(buttons).not.toContain('Manage or cancel');
  });
});
