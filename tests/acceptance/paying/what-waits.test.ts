import { PAID_ROUTES } from './server';
import { closeServers, BuyingPhone, somebody, type Pending, type Scene } from './phone';

/**
 * PAY-008: the message somebody wrote when no free one was left. It stays on the phone, in the box, until they send it.
 * The box and the sending belong to the coach's screen, which reads `pending` and asks `takePending` for it.
 */
const TEXT = 'Can I run tomorrow? My sleep was 5h, and it’s 30 °F 🥶';
const MESSAGE: Pending = { kind: 'message', text: TEXT };

let scene: Scene;
beforeEach(async () => {
  scene = await somebody({ tries: 'none left' });
  await scene.phone.telic.openSubscribe('coach', MESSAGE);
});
afterEach(closeServers);
afterEach(() => {
  // Whatever happened, the app itself never asked for a paid answer, and no model was called.
  const paid = PAID_ROUTES.map(([route]) => route);
  expect(scene.phone.asked.filter((call) => paid.includes(call))).toEqual([]);
  expect(scene.server.others).toEqual([]);
});

describe('a message, and no free one left', () => {
  it('[PAY-008] the sheet shows it word for word, and says that it is kept', () => {
    expect(scene.phone.sheet).toMatchObject({ asked: TEXT, kept: 'Saved. It sends when Pro is on.' });
  });

  it('[PAY-008] after closing the sheet the text is still there, as it was typed, and is not sent', () => {
    const { phone } = scene;
    phone.telic.closeSubscribe();
    expect(phone.pending).toEqual(MESSAGE);
    expect(phone.telic.takePending()).toBeNull();
    expect(phone.pending).toEqual(MESSAGE);
  });

  it('[PAY-008] it is still there after a cold start', async () => {
    const { phone } = scene;
    phone.telic.closeSubscribe();
    await phone.open();
    expect(phone.pending).toEqual(MESSAGE);
  });

  it('[PAY-008] closed, and bought from Settings later: it is given out to be sent, once', async () => {
    const { phone } = scene;
    phone.telic.closeSubscribe();
    await phone.telic.openSubscribe('settings');
    await phone.telic.buy();
    phone.telic.closeSubscribe();
    expect(phone.telic.takePending()).toEqual(MESSAGE);
    expect(phone.telic.takePending()).toBeNull();
    expect(phone.pending).toBeNull();
  });

  it('[PAY-008] bought at once: the button goes back to the coach, and the message is given out once', async () => {
    const { phone } = scene;
    await phone.telic.buy();
    expect(phone.sheet.button).toEqual({ title: 'Back to coach', live: true });
    phone.telic.closeSubscribe();
    expect([phone.telic.takePending(), phone.telic.takePending()]).toEqual([MESSAGE, null]);
  });

  it('[PAY-008] once it was sent, a cold start does not send it again', async () => {
    const { phone } = scene;
    await phone.telic.buy();
    phone.telic.takePending();
    await phone.open();
    expect(phone.telic.takePending()).toBeNull();
  });

  it.each(['the payment fails', 'they close it', 'it waits for approval'] as const)(
    '[PAY-008] when "%s", the text stays and is not sent',
    async (next) => {
      const { phone, store } = scene;
      store.next = next;
      await phone.telic.buy();
      expect(phone.telic.takePending()).toBeNull();
      expect(phone.pending).toEqual(MESSAGE);
    },
  );

  it('[PAY-008] the newer message takes the place of the older one', async () => {
    const { phone } = scene;
    const newer: Pending = { kind: 'message', text: 'And on Sunday?' };
    phone.telic.closeSubscribe();
    await phone.telic.openSubscribe('coach', newer);
    expect(phone.pending).toEqual(newer);
  });

  it('[PAY-008] its words reach neither our server nor the store', async () => {
    const { phone, server } = scene;
    const sent: string[] = [];
    const call = server.call.bind(server);
    server.call = (method, path, body, headers) => {
      sent.push(path, JSON.stringify(body ?? ''));
      return call(method, path, body, headers);
    };
    await phone.telic.buy();
    phone.telic.closeSubscribe();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.join(' ')).not.toContain('Can I run tomorrow');
  });

  it('[PAY-008] another phone of the same person does not have it', async () => {
    const other = await new BuyingPhone(scene.server, scene.store).open();
    expect(other.pending).toBeNull();
  });
});

describe('a photo or a check-in that waits', () => {
  it.each([
    ['photo', { kind: 'photo', uri: 'file:///made-up/lunch.jpg' }, 'Back to your photo'],
    ['checkin', { kind: 'checkin', week: 4 }, 'Open week 4'],
  ] as const)(
    '[PAY-008] opened from %s: it is kept, and after buying the button leads back to it',
    async (from, pending, back) => {
      const { phone } = scene;
      await phone.telic.openSubscribe(from, pending);
      expect(phone.sheet.kept).not.toBe('');
      await phone.telic.buy();
      expect(phone.sheet.button).toEqual({ title: back, live: true });
      expect(phone.telic.takePending()).toEqual(pending);
    },
  );
});
