import { PRICES } from './app-store';
import { closeServers, allOf, BuyingPhone, holdTime, somebody, wait, type Scene } from './phone';
import { CLOSED, OPEN } from './server';

/** PAY-002 and PAY-005: the button, and everything Apple and the network can do after it. */
const NOT_CHARGED = 'Nothing was charged.';

let scene: Scene;
beforeEach(async () => {
  scene = await somebody({ tries: 'none left' });
  await scene.phone.telic.openSubscribe('settings');
});
afterEach(closeServers);

/** Nothing was opened, on the phone and on the server, and the plan can still be bought. */
const expectStillFree = async () => {
  const { phone, server, store } = scene;
  expect(store.charged).toEqual([]);
  expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
  expect(await server.paidParts(phone.person)).toEqual(CLOSED);
  expect(phone.sheet.button).toEqual({ title: `Start yearly, ${PRICES.yearly}`, live: true });
};

describe('they pay', () => {
  it.each(['yearly', 'monthly'] as const)('[PAY-002] for the %s plan: that one is bought, once', async (plan) => {
    scene.phone.telic.choosePlan(plan);
    await scene.phone.telic.buy();
    expect(scene.store.charged).toEqual([plan]);
  });

  it('[PAY-002] every paid part opens on the phone, and the server agrees', async () => {
    const { phone, server } = scene;
    await phone.telic.buy();
    expect(phone.locked).toEqual([]);
    expect(await server.paidParts(phone.person)).toEqual(OPEN);
  });

  it('[PAY-002] RevenueCat gets the id our server knows this person by, and no id of its own', async () => {
    const { phone, server, store } = scene;
    await phone.telic.buy();
    expect(store.ids).toEqual([server.person(phone.person)]);
  });

  it('[PAY-002] the sheet says that Pro is on, until when it is paid, what comes then, and where to cancel', async () => {
    const { phone } = scene;
    await phone.telic.buy();
    expect(phone.sheet.said).toContain('Pro is on.');
    const all = allOf(phone.sheet);
    expect(all).toMatch(/Dec(ember)? 30/);
    expect(all).toContain(PRICES.yearly);
    expect(all).toMatch(/cancel/i);
    expect(all).not.toContain(NOT_CHARGED);
  });

  it('[PAY-002] still open after a cold start, also without signal', async () => {
    const { phone } = scene;
    await phone.telic.buy();
    phone.signal = 'no connection';
    await phone.open();
    expect(phone.locked).toEqual([]);
  });
});

describe('they pay, and something is slow', () => {
  const pays = async () => {
    holdTime();
    const buying = scene.phone.telic.buy();
    await wait(1);
    return buying;
  };

  it('[PAY-002] RevenueCat hears of it 3 seconds later: open within 10 seconds, without another tap', async () => {
    const { phone, store } = scene;
    store.heardAtOnce = false;
    void pays();
    await wait(3);
    await store.reachesRevenueCat();
    await wait(6);
    expect(phone.locked).toEqual([]);
  });

  it('[PAY-002] RevenueCat does not answer our server for 3 seconds: open within 10 seconds, without another tap', async () => {
    const { phone, server } = scene;
    server.revenueCat.trouble = 'no connection';
    void pays();
    await wait(3);
    server.revenueCat.trouble = null;
    await wait(6);
    expect(phone.locked).toEqual([]);
    expect(await server.paidParts(phone.person)).toEqual(OPEN);
  });

  it('[PAY-002] until our server knows, nothing opens, whatever the store says', async () => {
    const { phone, store } = scene;
    store.heardAtOnce = false;
    void pays();
    await wait(2);
    expect(store.charged).toEqual(['yearly']);
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
  });

  it('[PAY-002] until our server knows, the sheet never says that nothing was charged, and does not sell it again', async () => {
    const { phone, store } = scene;
    store.heardAtOnce = false;
    void pays();
    for (const sec of [1, 5, 10, 60]) {
      await wait(sec);
      expect(phone.sheet.said).not.toContain(NOT_CHARGED);
      expect(phone.sheet.button?.live ?? false).toBe(false);
    }
    expect(store.charged).toEqual(['yearly']);
  });

  it.each(['offline', 'no connection'] as const)(
    '[PAY-002] the signal goes when Apple has the money (%s): it opens once the signal is back, without another tap',
    async (gone) => {
      const { phone, server, store } = scene;
      store.heardAtOnce = false;
      store.onceItIsPaid = () => (phone.signal = gone);
      const buying = pays();
      await wait(30);
      phone.signal = true;
      await store.reachesRevenueCat();
      await phone.telic.checkPlan();
      await wait(1);
      await buying;
      expect(phone.locked).toEqual([]);
      expect(store.charged).toEqual(['yearly']);
      expect(await server.paidParts(phone.person)).toEqual(OPEN);
    },
  );
});

describe('they tap twice', () => {
  it('[PAY-002] before Apple has answered: one sheet of Apple, and one purchase', async () => {
    const { telic } = scene.phone;
    await Promise.all([telic.buy(), telic.buy()]);
    expect(scene.store.sheets).toEqual(['yearly']);
    expect(scene.store.charged).toEqual(['yearly']);
  });

  it('[PAY-002] while Apple is up, the button waits, and neither plan nor restore does anything', async () => {
    const { phone, store } = scene;
    let during = phone.sheet;
    store.whileItIsUp = async () => {
      phone.telic.choosePlan('monthly');
      await phone.telic.restore();
      during = phone.sheet;
    };
    await phone.telic.buy();
    expect(during.button).toEqual({ title: 'Waiting for Apple', live: false });
    expect(during.plans.find((p) => p.chosen)?.plan).toBe('yearly');
    expect(store.restored).toBe(0);
    expect(store.charged).toEqual(['yearly']);
  });
});

describe('they do not pay', () => {
  it('[PAY-005] Apple cannot take the payment: one plain line, nothing charged, nothing opened', async () => {
    scene.store.next = 'the payment fails';
    await scene.phone.telic.buy();
    expect(scene.phone.sheet.said).toBe('Apple could not take the payment. Nothing was charged.');
    await expectStillFree();
  });

  it('[PAY-005] they close Apple’s sheet: one plain line that asks nothing and blames nobody, nothing charged, nothing opened', async () => {
    scene.store.next = 'they close it';
    await scene.phone.telic.buy();
    const { said } = scene.phone.sheet;
    expect(said).not.toBe('');
    expect(said).not.toMatch(/\?|\n|error|could not|sorry|sure|why|miss/i);
    await expectStillFree();
  });

  it('[PAY-005] this Apple ID already pays for another Telic account: one plain line, nothing charged, nothing opened', async () => {
    scene.store.next = 'belongs to somebody else';
    await scene.phone.telic.buy();
    const { said } = scene.phone.sheet;
    expect(said).not.toBe('');
    expect(said).not.toMatch(/receipt|_|\bcode\b|\n/i);
    await expectStillFree();
  });

  it.each(['offline', 'no connection'] as const)(
    '[PAY-005] there is no signal when they tap (%s): it says so, and Apple’s sheet does not come up',
    async (gone) => {
      scene.phone.signal = gone;
      await scene.phone.telic.buy();
      expect(scene.phone.sheet.said).toBe('No connection. Nothing was charged.');
      expect(scene.store.sheets).toEqual([]);
      await expectStillFree();
    },
  );

  it('[PAY-005] the signal goes while Apple’s sheet is up, before they pay: it says so, and nothing is opened', async () => {
    const { phone, store } = scene;
    store.whileItIsUp = () => void (phone.signal = 'offline');
    await phone.telic.buy();
    expect(phone.sheet.said).toContain('No connection.');
    await expectStillFree();
  });

  it.each(['the payment fails', 'they close it'] as const)(
    '[PAY-005] after "%s" they can try again, and it works',
    async (first) => {
      const { phone, store } = scene;
      store.next = first;
      await phone.telic.buy();
      store.next = 'they pay';
      await phone.telic.buy();
      expect(store.charged).toEqual(['yearly']);
      expect(phone.locked).toEqual([]);
      expect(phone.sheet.said).toContain('Pro is on.');
    },
  );

  it('[PAY-005] a tap on the other plan takes the line away', async () => {
    const { phone, store } = scene;
    store.next = 'the payment fails';
    await phone.telic.buy();
    phone.telic.choosePlan('monthly');
    expect(phone.sheet.said).toBe('');
  });

  it('[PAY-005] free tries that are left stay left', async () => {
    const free = await somebody({ tries: 'all left' });
    const before = await free.server.triesLeft(free.phone.person);
    await free.phone.telic.openSubscribe('settings');
    free.store.next = 'the payment fails';
    await free.phone.telic.buy();
    expect(await free.server.triesLeft(free.phone.person)).toEqual(before);
    expect(free.phone.telic.isLocked('coach.message')).toBe(false);
  });
});

/** Whether somebody may buy before they sign in is a question in docs/build/BLOCKED.md. This holds for either answer. */
describe('somebody who has not signed in', () => {
  it('[PAY-002] never pays under an id that our server does not know', async () => {
    const { server, store } = scene;
    const phone = await new BuyingPhone(server, store).open();
    await phone.telic.openSubscribe('settings');
    await phone.telic.buy();
    const people = server.db.rows('SELECT id FROM people').map((row) => row.id);
    expect(store.ids.filter((id) => !people.includes(id))).toEqual([]);
    expect(phone.locked.length === 0).toBe(store.charged.length === 1);
  });
});
