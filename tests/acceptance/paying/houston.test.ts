/** @jest-environment ./tests/acceptance/today/houston-time.js */
import { closeServers, subscriber, type Scene } from './phone';
import { clockAt, LIMITS } from './server';

/**
 * The same days on a phone in Houston, 6 hours behind the server in winter. A plan that ends there on the evening of the
 * 29th ends on the 30th in UTC, and the day that counts is the one on the person's wall.
 */
let scene: Scene;
beforeEach(async () => {
  scene = await subscriber('monthly');
});
afterEach(closeServers);

it('[PAY-015] a plan that ends at 21:00 on January 29 in Houston says January 29', async () => {
  const { phone, server } = scene;
  clockAt('2027-01-10T18:00:00.000Z');
  const bought = { product: 'pro_monthly', until: '2027-01-30T03:00:00.000Z', cancelledAt: '2027-01-10T17:00:00.000Z' } as const;
  await server.changes(phone.person, 'CANCELLATION', bought, { cancel_reason: 'UNSUBSCRIBE' });
  await phone.telic.openYourPlan();
  expect(phone.yourPlan.said).toMatch(/Pro ends Jan(uary)? 29\b/);
});

it('[PAY-012] the locked price that is on offer until 23:30 on March 14 there, the day the clocks change, says March 14', async () => {
  const { phone, server } = scene;
  const PLAN_LIMITS = JSON.stringify({ ...LIMITS, foundingEndsAt: '2027-03-15T04:30:00.000Z' });
  server.settings = { ...server.settings, PLAN_LIMITS };
  await phone.telic.openSubscribe('settings');
  expect(phone.sheet.lock).toMatch(/Mar(ch)? 14\b/);
});
