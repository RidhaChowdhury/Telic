import { AppStore, PRICES } from './app-store';
import { closeServers, APPLE_ID, BuyingPhone, holdTime, somebody, wait, type Scene } from './phone';
import { CLOSED, clockAt, OPEN } from './server';

/** PAY-003: Restore, by somebody whose plan was bought elsewhere, and by somebody who never bought one. */
let scene: Scene;
afterEach(closeServers);

const NOT_FOUND = 'No plan found for this Apple account.';

describe('bought on another phone with the same Apple ID, by another Telic account', () => {
  beforeEach(async () => {
    scene = await somebody({ tries: 'none left' });
    const { phone, server, store } = scene;
    const earlier = await server.signedInPhone('000001.test');
    await store.boughtBefore(server.person(earlier), 'yearly');
    await phone.telic.checkPlan();
    await phone.telic.openSubscribe('settings');
  });

  it('[PAY-003] before Restore is tapped it is locked, and Apple was not asked', () => {
    expect(scene.phone.locked).toEqual(scene.phone.telic.PAID_PARTS);
    expect(scene.store.restored).toBe(0);
  });

  it('[PAY-003] Restore opens every paid part, on the phone and on the server, and says so', async () => {
    const { phone, server } = scene;
    await phone.telic.restore();
    expect(phone.locked).toEqual([]);
    expect(await server.paidParts(phone.person)).toEqual(OPEN);
    expect(phone.sheet.said).toContain('Found it. Pro is on.');
  });

  it('[PAY-003] nothing is charged for it', async () => {
    await scene.phone.telic.restore();
    expect(scene.store.charged).toEqual([]);
    expect(scene.store.sheets).toEqual([]);
  });

  it('[PAY-003] they tap the button to buy instead: Pro turns on, nothing is charged, and it says they had it', async () => {
    const { phone, server, store } = scene;
    await phone.telic.buy();
    expect(phone.sheet.said).toContain('You already have Pro.');
    expect(store.charged).toEqual([]);
    expect(phone.locked).toEqual([]);
    expect(await server.paidParts(phone.person)).toEqual(OPEN);
  });

  it('[PAY-003] Apple has it, and our server does not agree: nothing opens', async () => {
    const { phone, server } = scene;
    server.revenueCat.trouble = 'an error';
    holdTime();
    void phone.telic.restore();
    await wait(60);
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(phone.sheet.said).not.toContain('Pro is on.');
    expect(phone.sheet.said).not.toContain(NOT_FOUND);
  });

  it('[PAY-003] that account stays with whoever has it: one plain line, and nothing opens', async () => {
    const { phone, store } = scene;
    store.next = 'belongs to somebody else';
    await phone.telic.restore();
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(phone.sheet.said).not.toBe('');
    expect(phone.sheet.said).not.toMatch(/Pro is on|receipt|_|\bcode\b/i);
  });
});

describe('bought by the same Telic account', () => {
  it('[PAY-003] a new phone that signs in has it, without Restore', async () => {
    scene = await somebody({ tries: 'none left' });
    const { server, store, phone } = scene;
    await phone.telic.openSubscribe('settings');
    await phone.telic.buy();
    const fresh = await new BuyingPhone(server, store).open();
    await fresh.signIn(APPLE_ID);
    await fresh.telic.checkPlan();
    expect(fresh.locked).toEqual([]);
  });
});

describe('nothing to restore', () => {
  beforeEach(async () => {
    scene = await somebody({ tries: 'none left' });
    await scene.phone.telic.openSubscribe('settings');
  });

  it('[PAY-003] this Apple ID never bought a plan: it says that none was found, and what to try', async () => {
    const { phone } = scene;
    await phone.telic.restore();
    expect(phone.sheet.said).toContain(NOT_FOUND);
    expect(phone.sheet.said).toContain('If you bought it on another one, switch accounts and try again.');
    expect(phone.sheet.links).toContain('Contact us');
  });

  it('[PAY-003] it stays locked, nothing is charged, and the plans can still be bought', async () => {
    const { phone, server, store } = scene;
    await phone.telic.restore();
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(await server.paidParts(phone.person)).toEqual(CLOSED);
    expect(store.charged).toEqual([]);
    expect(phone.sheet.plans).toHaveLength(2);
    expect(phone.sheet.button).toEqual({ title: `Start yearly, ${PRICES.yearly}`, live: true });
  });

  it('[PAY-003] a plan that has ended is not found again', async () => {
    const { phone, server, store } = scene;
    await store.boughtBefore(server.person(phone.person), 'monthly', '2027-01-29T18:00:00.000Z');
    clockAt('2027-02-10T09:00:00.000Z');
    await phone.telic.restore();
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(phone.sheet.said).toContain(NOT_FOUND);
  });

  it('[PAY-003] another Apple ID in the App Store: what the first one bought is not found with it', async () => {
    const { server, phone } = scene;
    await phone.telic.buy();
    const other = await new BuyingPhone(server, new AppStore(server)).open();
    await other.signIn('000001.test');
    await server.useEveryTry(other.person);
    await other.telic.checkPlan();
    await other.telic.openSubscribe('settings');
    await other.telic.restore();
    expect(other.locked).toEqual(other.telic.PAID_PARTS);
    expect(other.sheet.said).toContain(NOT_FOUND);
  });

  it.each(['offline', 'no connection'] as const)(
    '[PAY-003] without signal (%s) it says that there is no connection, and not that none was found',
    async (gone) => {
      const { phone } = scene;
      phone.signal = gone;
      await phone.telic.restore();
      expect(phone.sheet.said).toMatch(/no connection/i);
      expect(phone.sheet.said).not.toContain(NOT_FOUND);
    },
  );
});

describe('Restore on Your plan', () => {
  beforeEach(async () => {
    scene = await somebody({ tries: 'none left' });
    await scene.phone.telic.openYourPlan();
  });

  it('[PAY-003] says there that none was found, and does not bring up the sheet', async () => {
    const { phone } = scene;
    await phone.telic.restore();
    expect(phone.yourPlan.said).toContain(NOT_FOUND);
    expect(phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-003] opens every paid part when there is one', async () => {
    const { phone, server, store } = scene;
    await store.boughtBefore(server.person(await server.signedInPhone('000001.test')), 'monthly');
    await phone.telic.restore();
    expect(phone.locked).toEqual([]);
  });
});

describe('Restore is only ever a tap', () => {
  it('[PAY-003] opening the app, the sheet and Your plan never asks Apple, who could ask for a password', async () => {
    scene = await somebody({ tries: 'none left' });
    const { phone, store } = scene;
    await phone.telic.openSubscribe('coach', { kind: 'message', text: 'Can I run tomorrow?' });
    phone.telic.closeSubscribe();
    await phone.telic.openYourPlan();
    await phone.open();
    expect(store.restored).toBe(0);
  });
});
