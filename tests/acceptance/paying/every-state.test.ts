import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { closeServers, allOf, somebody, type Scene, type SheetText } from './phone';
import { clockAt, LIMITS } from './server';

/** PAY-011, the words: every state of the sheet (docs/USER_FLOWS.md, section 8, and docs/specs/paywall.md, 2.2), as somebody comes to it. */
const FOUNDING_ENDS = '2027-01-15T12:00:00.000Z';

const buying = (next: Scene['store']['next']) => async (scene: Scene) => {
  scene.store.next = next;
  await scene.phone.telic.buy();
};
const STATES: Record<string, (scene: Scene) => void | Promise<void>> = {
  'open, with the line about the locked price': () => undefined,
  'open, once that is over': async ({ phone }) => {
    phone.telic.closeSubscribe();
    clockAt('2027-02-01T09:00:00.000Z');
    await phone.telic.openSubscribe('settings');
  },
  'that ended while it was open': async ({ phone }) => {
    clockAt('2027-02-01T09:00:00.000Z');
    await phone.telic.buy();
  },
  'with their message': async ({ phone }) => {
    await phone.telic.openSubscribe('coach', { kind: 'message', text: 'Can I run tomorrow?' });
  },
  'with their photo': async ({ phone }) => {
    await phone.telic.openSubscribe('photo', { kind: 'photo', uri: 'file:///made-up/lunch.jpg' });
  },
  'with their check-in': async ({ phone }) => {
    await phone.telic.openSubscribe('checkin', { kind: 'checkin', week: 4 });
  },
  'prices did not load': async ({ phone, store }) => {
    phone.telic.closeSubscribe();
    store.prices = null;
    await phone.telic.openSubscribe('settings');
  },
  'no signal': async (scene) => {
    scene.phone.signal = 'no connection';
    await scene.phone.telic.buy();
  },
  'purchases turned off': async ({ phone, store }) => {
    phone.telic.closeSubscribe();
    store.mayPay = false;
    await phone.telic.openSubscribe('settings');
  },
  bought: buying('they pay'),
  closed: buying('they close it'),
  failed: buying('the payment fails'),
  'waiting for approval': buying('it waits for approval'),
  'belongs to somebody else': buying('belongs to somebody else'),
  'already owned': async ({ phone, server, store }) => {
    await store.boughtBefore(server.person(await server.signedInPhone('000001.test')), 'yearly');
    await phone.telic.buy();
  },
  restored: async ({ phone, server, store }) => {
    await store.boughtBefore(server.person(await server.signedInPhone('000001.test')), 'yearly');
    await phone.telic.restore();
  },
  'nothing to restore': ({ phone }) => phone.telic.restore(),
};

let scene: Scene;
beforeEach(async () => {
  scene = await somebody({ tries: 'none left' });
  scene.server.settings = {
    ...scene.server.settings,
    PLAN_LIMITS: JSON.stringify({ ...LIMITS, foundingEndsAt: FOUNDING_ENDS }),
  };
  await scene.phone.telic.openSubscribe('settings');
});
afterEach(closeServers);

/** Its first moment, while the store has not answered, and the moment Apple's sheet is up, are seen from inside a call. */
const inBetween = async (): Promise<[string, SheetText][]> => {
  const { phone, store } = scene;
  const seen: [string, SheetText][] = [];
  store.whileItIsUp = () => void seen.push(['waiting for Apple', phone.sheet]);
  store.next = 'they close it';
  await phone.telic.buy();
  phone.telic.closeSubscribe();
  store.silent = true;
  const opening = phone.telic.openSubscribe('settings');
  seen.push(['loading', phone.sheet]);
  store.answers();
  await opening;
  return seen;
};

const PRESSING =
  /%|\bpercent|\bsav(e|es|ing|ings)\b|\bdiscount|\bsale\b|\bdeal\b|\bbest\b|\bpopular|\brecommended|\blast chance|\bonly today|\btoday only|\bhurry|\blimited|\bdon.t miss|\bnow or|\binstead of|\bfree trial|\b(seconds?|minutes?|hours?|days?) left|\d+:\d\d|\u0336|\u2014|!/i;
/** Weight, body and missed sessions have nothing to do with paying. */
const PERSONAL = /\bweight|\bbody\b|\bfat\b|\bmissed/i;
const IN_CODE = /\b[A-Z]+_[A-Z_]+\b|undefined|\bnull\b|\bNaN\b|\[object/;

const expectPlain = (sheet: SheetText) => {
  const all = allOf(sheet);
  expect(all).not.toMatch(PRESSING);
  expect(all).not.toMatch(PERSONAL);
  expect(all).not.toMatch(IN_CODE);
};

describe('the words of the sheet', () => {
  it.each(Object.entries(STATES))('[PAY-011] %s: no timer, badge, percentage or pressure', async (_, comesTo) => {
    await comesTo(scene);
    expectPlain(scene.phone.sheet);
  });

  it.each(Object.entries(STATES))('[PAY-001] %s: there is always a way to close it', async (_, comesTo) => {
    await comesTo(scene);
    expect(scene.phone.sheet.close).toBe('Close');
    scene.phone.telic.closeSubscribe();
    expect(scene.phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-011] in its first moment, and while Apple’s sheet is up: the same', async () => {
    const seen = await inBetween();
    expect(seen.map(([name]) => name)).toEqual(['waiting for Apple', 'loading']);
    for (const [, sheet] of seen) expectPlain(sheet);
  });

  it('[PAY-011] nothing on it is drawn crossed out, and nothing on it counts down', () => {
    const src = join(__dirname, '../../../src');
    const drawn = [
      join(src, 'app/subscribe.tsx'),
      ...readdirSync(join(src, 'ui/subscribe'), { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.tsx?$/.test(file) && !/__tests__|\.test\./.test(file))
        .map((file) => join(src, 'ui/subscribe', file)),
    ];
    for (const file of drawn) expect(readFileSync(file, 'utf8')).not.toMatch(/line-through|setInterval|countdown/i);
  });
});
