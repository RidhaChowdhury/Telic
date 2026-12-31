import { ELSEWHERE, PRICES } from './app-store';
import { closeServers, allOf, somebody, type Scene } from './phone';

/** PAY-001 and PAY-009: what stands on the sheet before anybody buys. How it looks and the taps are for the flow and the pictures. */
let scene: Scene;
beforeEach(async () => {
  scene = await somebody({ tries: 'none left' });
});
afterEach(closeServers);

/** The store is asked and does not answer. The sheet is up, as in its first moment. */
const openWithoutAnswer = async () => {
  const { phone, store } = scene;
  store.silent = true;
  const opening = phone.telic.openSubscribe('settings');
  return { opening };
};

describe('the sheet, when the store has said its prices', () => {
  beforeEach(() => scene.phone.telic.openSubscribe('settings'));

  it('[PAY-001] names what is paid: the coach, food photos and the Monday check-in', () => {
    const { title, included } = scene.phone.sheet;
    expect(title).toBe('Telic Pro');
    for (const paid of [/coach/i, /photo/i, /check-in/i]) expect(included.join(' | ')).toMatch(paid);
  });

  it('[PAY-001] says that logging and the daily recovery stay free', () => {
    const { free } = scene.phone.sheet;
    for (const always of [/free/i, /log/i, /recovery/i]) expect(free).toMatch(always);
  });

  it('[PAY-001] has two plans, each with its name, its length and the whole amount as the App Store writes it', () => {
    const { plans } = scene.phone.sheet;
    expect(plans).toHaveLength(2);
    const [yearly, monthly] = [plans.find((p) => p.plan === 'yearly'), plans.find((p) => p.plan === 'monthly')];
    expect(yearly).toMatchObject({ name: expect.stringMatching(/yearly/i), length: expect.stringMatching(/year/i) });
    expect(monthly).toMatchObject({ name: expect.stringMatching(/monthly/i), length: expect.stringMatching(/month/i) });
    expect([yearly?.price, monthly?.price]).toEqual([PRICES.yearly, PRICES.monthly]);
  });

  it.each([
    ['yearly', 'Start yearly', 'every year', PRICES.yearly],
    ['monthly', 'Start monthly', 'every month', PRICES.monthly],
  ] as const)('[PAY-001] with %s chosen, the button and the terms name that plan and its amount', (plan, start, often, price) => {
    scene.phone.telic.choosePlan(plan);
    const { plans, button, terms } = scene.phone.sheet;
    expect(plans.filter((p) => p.chosen).map((p) => p.plan)).toEqual([plan]);
    expect(button).toEqual({ title: `${start}, ${price}`, live: true });
    expect(terms).toContain(price);
    expect(terms).toContain(often);
  });

  it('[PAY-001] says before the purchase that it goes on until they cancel, and where to cancel', () => {
    const { terms } = scene.phone.sheet;
    expect(terms).toContain('until you cancel');
    expect(terms).toMatch(/cancel any time in your Apple account/i);
  });

  it('[PAY-001] has restore, the terms and the privacy text', () => {
    const { restore, links } = scene.phone.sheet;
    expect(restore).toBe('Restore');
    expect(links).toEqual(expect.arrayContaining([expect.stringMatching(/terms/i), expect.stringMatching(/privacy/i)]));
  });

  it('[PAY-001] a tap on a plan buys nothing', () => {
    scene.phone.telic.choosePlan('monthly');
    scene.phone.telic.choosePlan('yearly');
    expect(scene.store.sheets).toEqual([]);
  });

  it('[PAY-001] opened again in the App Store of another country, it has only the prices of that one', async () => {
    const { phone, store } = scene;
    phone.telic.closeSubscribe();
    store.prices = ELSEWHERE;
    await phone.telic.openSubscribe('settings');
    expect(phone.sheet.plans.map((p) => p.price).sort()).toEqual(Object.values(ELSEWHERE).sort());
    for (const old of Object.values(PRICES)) expect(allOf(phone.sheet)).not.toContain(old);
  });
});

describe('closing it', () => {
  it('[PAY-001] Close and Keep using Telic free are there from the first moment, before the store has answered', async () => {
    const { opening } = await openWithoutAnswer();
    expect(scene.phone.sheet).toMatchObject({ close: 'Close', keep: 'Keep using Telic free' });
    scene.store.answers();
    await opening;
  });

  it('[PAY-001] until the store answers there is no price and no button to buy', async () => {
    const { opening } = await openWithoutAnswer();
    expect(scene.phone.sheet).toMatchObject({ plans: [], button: null });
    scene.store.answers();
    await opening;
  });

  it('[PAY-001] closed before the store has answered, it does not come back when the prices arrive', async () => {
    const { opening } = await openWithoutAnswer();
    scene.phone.telic.closeSubscribe();
    scene.store.answers();
    await opening;
    expect(scene.phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-001] closed, nothing was bought and nothing was opened or locked by it', async () => {
    const { phone, store } = scene;
    const before = phone.locked;
    await phone.telic.openSubscribe('photo', { kind: 'photo', uri: 'file:///made-up/lunch.jpg' });
    phone.telic.closeSubscribe();
    expect(phone.sheetIsOpen).toBe(false);
    expect(store.sheets).toEqual([]);
    expect(phone.locked).toEqual(before);
  });
});

describe('when prices do not load', () => {
  const WITHOUT: [string, (s: Scene) => void][] = [
    ['there is no signal', ({ phone }) => (phone.signal = 'no connection')],
    ['the connection fails', ({ phone }) => (phone.signal = 'offline')],
    ['the store has nothing to sell', ({ store }) => (store.prices = null)],
  ];

  it.each(WITHOUT)('[PAY-009] because %s: no price, no plan, no button to buy, and one line that says so', async (_, happens) => {
    happens(scene);
    await scene.phone.telic.openSubscribe('settings');
    const { sheet } = scene.phone;
    expect(sheet).toMatchObject({ plans: [], button: null, terms: '', lock: '' });
    for (const price of Object.values(PRICES)) expect(allOf(sheet)).not.toContain(price);
    expect(sheet.said).toContain('Prices did not load.');
  });

  it.each(WITHOUT)('[PAY-009] because %s: Try again brings them, once the store can say them', async (_, happens) => {
    const { phone, store } = scene;
    happens(scene);
    await phone.telic.openSubscribe('settings');
    expect(phone.sheet.tryAgain).toBe('Try again');
    phone.signal = true;
    store.prices = PRICES;
    await phone.telic.loadPrices();
    expect(phone.sheet.plans.map((p) => p.price).sort()).toEqual(Object.values(PRICES).sort());
    expect(phone.sheet).toMatchObject({ said: '', tryAgain: '', button: { live: true } });
  });

  it('[PAY-009] Try again without signal says the same again, and Close still works', async () => {
    const { phone } = scene;
    phone.signal = 'no connection';
    await phone.telic.openSubscribe('settings');
    await phone.telic.loadPrices();
    expect(phone.sheet).toMatchObject({ plans: [], button: null, tryAgain: 'Try again', close: 'Close' });
    phone.telic.closeSubscribe();
    expect(phone.sheetIsOpen).toBe(false);
  });

  it('[PAY-009] prices from the last time are not shown while the store cannot be asked', async () => {
    const { phone } = scene;
    await phone.telic.openSubscribe('settings');
    phone.telic.closeSubscribe();
    await phone.open();
    phone.signal = 'no connection';
    await phone.telic.openSubscribe('settings');
    expect(phone.sheet).toMatchObject({ plans: [], button: null });
  });

  it('[PAY-009] purchases are turned off on this iPhone: no price and no button, and it says that', async () => {
    const { phone, store } = scene;
    store.mayPay = false;
    await phone.telic.openSubscribe('settings');
    expect(phone.sheet).toMatchObject({ plans: [], button: null });
    expect(phone.sheet.said).toBe('Purchases are turned off on this iPhone.');
  });
});
