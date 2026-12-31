import { PRICES } from './app-store';
import { closeServers, allOf, somebody, type Scene } from './phone';
import { clockAt, LIMITS } from './server';

/** PAY-012, the phone's half: the line about the locked price, and who is a founding member. The rule is tested in founding.test.ts. */
const UNTIL = '2027-03-10T12:00:00.000Z';
const BEFORE = '2027-03-10T11:59:00.000Z';
const AFTER = '2027-03-10T12:01:00.000Z';
const MONTH = 31 * 86_400_000;

let scene: Scene;
beforeEach(async () => {
  scene = await somebody({ tries: 'none left' });
  scene.server.settings = {
    ...scene.server.settings,
    PLAN_LIMITS: JSON.stringify({ ...LIMITS, foundingEndsAt: UNTIL }),
  };
  await scene.phone.telic.checkPlan();
});
afterEach(closeServers);

const openAt = async (now: string) => {
  clockAt(now);
  await scene.phone.telic.openSubscribe('settings');
  return scene.phone.sheet;
};
/** What can be bought, without what is chosen. */
const onOffer = () => scene.phone.sheet.plans.map(({ plan, name, length, price }) => ({ plan, name, length, price }));

describe('the line about the locked price', () => {
  it('[PAY-012] while it is on offer, it names the yearly plan, the last day and the normal price of a year', async () => {
    const { lock } = await openAt(BEFORE);
    expect(lock).toMatch(/yearly/i);
    expect(lock).toMatch(/Mar(ch)? 10/);
    expect(lock).toContain(PRICES.yearly);
  });

  it('[PAY-012] it promises the price only for as long as they stay', async () => {
    const { lock } = await openAt(BEFORE);
    expect(lock).toMatch(/as long as you stay/i);
  });

  it('[PAY-012] once it is over, the line is gone', async () => {
    const { lock } = await openAt(AFTER);
    expect(lock).toBe('');
  });

  it('[PAY-012] the two plans and their prices are the same before and after', async () => {
    await openAt(BEFORE);
    const before = onOffer();
    scene.phone.telic.closeSubscribe();
    await openAt(AFTER);
    expect(before).toHaveLength(2);
    expect(onOffer()).toEqual(before);
  });

  it('[PAY-012] it goes by the server: a phone whose date is a month ahead still sees it', async () => {
    scene.phone.aheadMs = MONTH;
    const { lock } = await openAt(new Date(Date.parse('2027-03-01T12:00:00.000Z') + MONTH).toISOString());
    expect(lock).toMatch(/Mar(ch)? 10/);
  });
});

describe('it ends while the sheet is open', () => {
  beforeEach(async () => {
    await openAt(BEFORE);
    clockAt(AFTER);
    await scene.phone.telic.buy();
  });

  it('[PAY-012] the first tap opens nothing of Apple’s and charges nothing', () => {
    expect(scene.store.sheets).toEqual([]);
    expect(scene.store.charged).toEqual([]);
  });

  it('[PAY-012] one line says that it ended, that the price is the same, and that nothing was charged', () => {
    const { said, lock } = scene.phone.sheet;
    expect(lock).toBe('');
    expect(said).toMatch(/ended/i);
    expect(said).toMatch(/Mar(ch)? 10/);
    expect(said).toContain(PRICES.yearly);
    expect(said).toContain('Nothing was charged.');
  });

  it('[PAY-012] a second tap buys as usual', async () => {
    await scene.phone.telic.buy();
    expect(scene.store.charged).toEqual(['yearly']);
    expect(scene.phone.locked).toEqual([]);
  });
});

describe('Founding member on Your plan', () => {
  const bought = async (plan: 'yearly' | 'monthly', at: string) => {
    const { telic } = scene.phone;
    await openAt(at);
    telic.choosePlan(plan);
    await telic.buy();
    telic.closeSubscribe();
    await telic.openYourPlan();
    if (scene.store.charged.length !== 1) throw new Error('Nothing was bought');
    return allOf(scene.phone.yourPlan);
  };

  it('[PAY-012] for the yearly plan, bought while it was on offer', async () => {
    expect(await bought('yearly', BEFORE)).toContain('Founding member');
  });

  it('[PAY-012] not for the monthly plan, bought while it was on offer', async () => {
    expect(await bought('monthly', BEFORE)).not.toContain('Founding member');
  });

  it('[PAY-012] not for the yearly plan, bought once it was over', async () => {
    expect(await bought('yearly', AFTER)).not.toContain('Founding member');
  });
});
