import { closeServers, holdTime, somebody, wait, type Scene } from './phone';
import { CLOSED, OPEN } from './server';

/** PAY-016: Ask to Buy, or a bank that has to agree first. The yes comes later, perhaps while Telic is closed. */
let scene: Scene;
beforeEach(async () => {
  scene = await somebody({ tries: 'none left' });
  scene.store.next = 'it waits for approval';
  await scene.phone.telic.openSubscribe('settings');
  await scene.phone.telic.buy();
});
afterEach(closeServers);

const WAITING = 'Waiting for approval';

describe('while it waits', () => {
  it('[PAY-016] the sheet says so, and the button cannot be tapped', () => {
    const { said, button } = scene.phone.sheet;
    expect(said).toContain(WAITING);
    expect(button?.live ?? false).toBe(false);
  });

  it('[PAY-016] nothing is charged and nothing opens, on the phone and on the server', async () => {
    const { phone, server, store } = scene;
    expect(store.charged).toEqual([]);
    expect(phone.locked).toEqual(phone.telic.PAID_PARTS);
    expect(await server.paidParts(phone.person)).toEqual(CLOSED);
  });

  it('[PAY-016] Your plan says it too', async () => {
    const { phone } = scene;
    phone.telic.closeSubscribe();
    await phone.telic.openYourPlan();
    expect(phone.yourPlan.said).toContain(WAITING);
  });

  it('[PAY-016] Your plan still says it after a cold start', async () => {
    const { phone } = scene;
    await phone.open();
    await phone.telic.openYourPlan();
    expect(phone.yourPlan.said).toContain(WAITING);
  });

  it('[PAY-016] a second tap does not ask for approval a second time', async () => {
    await scene.phone.telic.buy();
    expect(scene.store.sheets).toEqual(['yearly']);
  });
});

describe('Apple approves it', () => {
  it('[PAY-016] with Telic open: paid parts open within 10 seconds, without another tap, and the sheet says that Pro is on', async () => {
    const { phone, server, store } = scene;
    holdTime();
    await store.approves();
    await wait(9);
    expect(phone.locked).toEqual([]);
    expect(await server.paidParts(phone.person)).toEqual(OPEN);
    expect(phone.sheet.said).toContain('Pro is on.');
  });

  it('[PAY-016] while Telic is closed: paid parts are open when it is opened, without a tap', async () => {
    const { phone, store } = scene;
    store.appIsGone();
    await store.approves();
    await phone.open();
    expect(phone.locked).toEqual([]);
  });

  it('[PAY-016] while Telic was in the background: open when it comes to the front', async () => {
    const { phone, store } = scene;
    store.appIsGone();
    await store.approves();
    await phone.telic.checkPlan();
    expect(phone.locked).toEqual([]);
  });

  it('[PAY-016] after it, nothing says any more that it waits', async () => {
    const { phone, store } = scene;
    await store.approves();
    await phone.open();
    await phone.telic.openYourPlan();
    expect(phone.yourPlan.said).not.toContain(WAITING);
  });

  it('[PAY-016] it is charged once', async () => {
    await scene.store.approves();
    await scene.phone.telic.checkPlan();
    expect(scene.store.charged).toEqual(['yearly']);
  });
});
