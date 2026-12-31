import { LIMITS, PayingServer, clockAt, type Outcome, type PayingPhone, type What } from './server';

/** PAY-013. Three messages and two photos to try, once for each person, counted on the server. */
const APPLE_ID = '000000.test';
const ALL = { messagesLeft: LIMITS.tasteMessages, photosLeft: LIMITS.tastePhotos };
const NONE = { messagesLeft: 0, photosLeft: 0 };

let server: PayingServer;
let phone: PayingPhone;

beforeEach(async () => {
  server = new PayingServer();
  phone = await server.phone();
});
afterEach(() => server.close());

describe('what uses up a free try', () => {
  it('[PAY-013] a new person has all of them', async () => {
    expect(await server.triesLeft(phone)).toEqual(ALL);
  });

  it('[PAY-013] an answered message costs one message and no photo', async () => {
    await server.answered(phone, 'coach');
    expect(await server.triesLeft(phone)).toEqual({ messagesLeft: 2, photosLeft: 2 });
  });

  it('[PAY-013] a photo that was read costs one photo and no message', async () => {
    await server.answered(phone, 'photo');
    expect(await server.triesLeft(phone)).toEqual({ messagesLeft: 3, photosLeft: 1 });
  });

  const FREE_OF_CHARGE: [Outcome, What][] = (['refused', 'failed', 'safety'] as const).flatMap((outcome) =>
    (['coach', 'photo'] as const).map((what): [Outcome, What] => [outcome, what]),
  );
  it.each(FREE_OF_CHARGE)('[PAY-013] an answer that ended as "%s" costs nothing: %s', async (outcome, what) => {
    await server.answered(phone, what);
    const before = await server.triesLeft(phone);
    await server.answered(phone, what, outcome);
    expect(await server.triesLeft(phone)).toEqual(before);
  });

  it('[PAY-013] the same message sent again, because its answer got lost, costs one', async () => {
    await server.answered(phone, 'coach', 'answered', 'turn-again');
    await server.answered(phone, 'coach', 'answered', 'turn-again');
    expect((await server.triesLeft(phone)).messagesLeft).toBe(2);
  });

  it('[PAY-013] a message that failed first and was answered when sent again costs one', async () => {
    await server.answered(phone, 'coach', 'failed', 'turn-again');
    await server.answered(phone, 'coach', 'answered', 'turn-again');
    expect((await server.triesLeft(phone)).messagesLeft).toBe(2);
  });

  it('[PAY-013] two messages answered at the same moment cost two', async () => {
    await Promise.all([server.answered(phone, 'coach'), server.answered(phone, 'coach')]);
    expect((await server.triesLeft(phone)).messagesLeft).toBe(1);
  });

  it('[PAY-013] one message answered twice at the same moment costs one', async () => {
    const twice = () => server.answered(phone, 'coach', 'answered', 'turn-twice');
    await Promise.all([twice(), twice()]);
    expect((await server.triesLeft(phone)).messagesLeft).toBe(2);
  });

  it('[PAY-013] somebody else has their own, even when both phones made up the same id', async () => {
    const other = await server.phone();
    await server.answered(other, 'coach', 'answered', 'turn-same');
    expect(await server.triesLeft(phone)).toEqual(ALL);
    await server.answered(phone, 'coach', 'answered', 'turn-same');
    expect((await server.triesLeft(phone)).messagesLeft).toBe(2);
  });
});

describe('answers while somebody pays', () => {
  it('[PAY-013] use up no free try: those they had left are there when the plan has ended', async () => {
    const bought = { product: 'pro_monthly', until: '2027-01-30T17:55:00.000Z' } as const;
    await server.answered(phone, 'coach');
    await server.buys(phone, bought);
    await server.answered(phone, 'coach');
    await server.answered(phone, 'photo');
    clockAt('2027-01-30T18:00:00.000Z');
    await server.changes(phone, 'EXPIRATION', bought, { expiration_reason: 'UNSUBSCRIBE' });
    expect(await server.triesLeft(phone)).toEqual({ messagesLeft: 2, photosLeft: 2 });
  });
});

describe('the last free try', () => {
  const use = async (what: What, times: number) => {
    for (let n = 0; n < times; n += 1) await server.answered(phone, what);
  };

  it.each([
    ['coach', LIMITS.tasteMessages],
    ['photo', LIMITS.tastePhotos],
  ] as const)('[PAY-013] %s is open with one left, and closed with none', async (what, all) => {
    await use(what, all - 1);
    expect(await server.isOpen(phone, what)).toBe('open');
    await use(what, 1);
    expect(await server.isOpen(phone, what)).toBe('plan_required');
  });

  it('[PAY-013] photos stay open when only the messages are used up', async () => {
    await use('coach', LIMITS.tasteMessages);
    expect(await server.isOpen(phone, 'photo')).toBe('open');
  });

  it('[PAY-013] messages stay open when only the photos are used up', async () => {
    await use('photo', LIMITS.tastePhotos);
    expect(await server.isOpen(phone, 'coach')).toBe('open');
  });

  it('[PAY-013] what is left never goes under 0, also when the number of tries was made smaller', async () => {
    await server.useEveryTry(phone);
    server.settings = { ...server.settings, PLAN_LIMITS: JSON.stringify({ ...LIMITS, tasteMessages: 1, tastePhotos: 1 }) };
    expect(await server.triesLeft(phone)).toEqual(NONE);
    expect(await server.isOpen(phone, 'coach')).toBe('plan_required');
  });

  it('[PAY-013] a server where the numbers were forgotten gives no free try', async () => {
    server.settings = { ...server.settings, PLAN_LIMITS: undefined };
    expect(await server.triesLeft(phone)).toEqual(NONE);
    expect(await server.isOpen(phone, 'coach')).toBe('plan_required');
    expect(await server.isOpen(phone, 'photo')).toBe('plan_required');
  });

  it('[PAY-013] the page of the plan shows the same count, and that it does not come back', async () => {
    await server.answered(phone, 'coach');
    await server.answered(phone, 'photo');
    const me = await server.me(phone);
    expect(me.coach.cap).toEqual({ limit: 3, used: 1, resetsAt: null });
    expect(me.photos).toEqual({ limit: 2, used: 1, resetsAt: null });
  });
});

describe('what does not start the count again', () => {
  it('[PAY-013] the app installed again, after signing in: the same count goes on', async () => {
    const before = await server.signedInPhone(APPLE_ID);
    await server.answered(before, 'coach');
    await server.answered(before, 'photo');
    const again = await server.signedInPhone(APPLE_ID);
    expect(await server.triesLeft(again)).toEqual({ messagesLeft: 2, photosLeft: 1 });
  });

  it('[PAY-013] the app installed again with none left: both stay closed', async () => {
    await server.useEveryTry(await server.signedInPhone(APPLE_ID));
    const again = await server.signedInPhone(APPLE_ID);
    expect(await server.triesLeft(again)).toEqual(NONE);
    expect(await server.isOpen(again, 'coach')).toBe('plan_required');
    expect(await server.isOpen(again, 'photo')).toBe('plan_required');
  });

  it('[PAY-013] the app installed again with none left, and new tries used before signing in', async () => {
    await server.useEveryTry(await server.signedInPhone(APPLE_ID));
    await server.answered(phone, 'coach');
    await server.answered(phone, 'photo');
    await server.signIn(phone, APPLE_ID);
    expect(await server.triesLeft(phone)).toEqual(NONE);
    expect(await server.isOpen(phone, 'coach')).toBe('plan_required');
    expect(await server.isOpen(phone, 'photo')).toBe('plan_required');
  });

  it('[PAY-013] two messages before the app was installed again and two after it: all three are used', async () => {
    const before = await server.signedInPhone(APPLE_ID);
    for (const one of [before, before, phone, phone]) await server.answered(one, 'coach');
    await server.signIn(phone, APPLE_ID);
    expect(await server.triesLeft(phone)).toEqual({ messagesLeft: 0, photosLeft: 2 });
  });

  it('[PAY-013] signing in for the first time', async () => {
    await server.useEveryTry(phone);
    await server.signIn(phone, APPLE_ID);
    expect(await server.triesLeft(phone)).toEqual(NONE);
  });

  it('[PAY-013] signing in to an account that has tries left, on a phone that has none', async () => {
    await server.signedInPhone(APPLE_ID);
    await server.useEveryTry(phone);
    await server.signIn(phone, APPLE_ID);
    expect(await server.triesLeft(phone)).toEqual(NONE);
  });

  it('[PAY-013] a new day, a new month and a new year', async () => {
    await server.useEveryTry(phone);
    for (const later of ['2026-12-31T18:00:00.000Z', '2027-01-30T18:00:00.000Z', '2028-02-01T18:00:00.000Z']) {
      clockAt(later);
      expect(await server.triesLeft(phone)).toEqual(NONE);
    }
  });

  it('[PAY-013] a no to the coach and to photos, and then a yes', async () => {
    await server.useEveryTry(phone);
    for (const [granted, clock] of [
      [false, '10:00'],
      [true, '11:00'],
    ] as const) {
      await phone.answer('coach', granted, `2026-12-30T${clock}:00.000Z`);
      await phone.answer('food_photo', granted, `2026-12-30T${clock}:00.000Z`);
    }
    expect(await server.triesLeft(phone)).toEqual(NONE);
  });

  it('[PAY-013] a plan that was bought and has ended', async () => {
    await server.useEveryTry(phone);
    const bought = { product: 'pro_monthly', until: '2027-01-30T17:55:00.000Z' } as const;
    await server.buys(phone, bought);
    clockAt('2027-01-30T18:00:00.000Z');
    await server.changes(phone, 'EXPIRATION', bought, { expiration_reason: 'UNSUBSCRIBE' });
    expect(await server.triesLeft(phone)).toEqual(NONE);
  });
});
