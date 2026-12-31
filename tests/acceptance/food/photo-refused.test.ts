import { named, NOTHING_THERE, plate } from './photo-models';
import { holdTime, MONTHLY, photoOf, PhotoServer, PRICE, wait, type Reading, type ServerPhone } from './photo-server';

/** Photos that are not read, and what counts toward a limit. The numbers of the limits are invented. */
jest.setTimeout(20_000);

const BREAD = named('Juniper flat bread', 80, [260, 9, 50, 2]);

let server: PhotoServer;
let phone: ServerPhone;
const start = async (...how: ConstructorParameters<typeof PhotoServer>) => {
  server?.close();
  server = new PhotoServer(...how);
  server.reader.sees(plate([BREAD]));
  phone = await server.phone('food_photo');
};
beforeEach(() => start());
afterEach(() => server.close());

const read = async (times = 1) => {
  for (let n = 0; n < times; n += 1) expect((await server.read(phone)).names).toEqual(['Juniper flat bread']);
};
/** Refused, and nobody has seen this photo. */
const expectRefused = async (error: string, photo: unknown = photoOf()): Promise<Reading> => {
  const before = [server.reader.asked.length, server.sorter.sent.length];
  const reading = await server.read(phone, photo);
  expect(reading.refusal?.error).toBe(error);
  expect([server.reader.asked.length, server.sorter.sent.length]).toEqual(before);
  return reading;
};

describe('somebody who did not say yes to photos', () => {
  it('[FOOD-018] is refused, and no model sees the photo', async () => {
    phone = await server.phone();
    const { refusal } = await expectRefused('consent_required');
    expect(refusal?.consent).toBe('food_photo');
  });

  it('[FOOD-018] is refused with a yes to the coach, and with a yes to the backup of food', async () => {
    phone = await server.phone('coach', 'food');
    await expectRefused('consent_required');
  });

  it('[FOOD-018] is refused from the moment they take the yes back, also when they pay', async () => {
    await server.buys(phone);
    await read();
    await phone.answer('food_photo', false, '2026-12-30T18:00:00.000Z');
    await expectRefused('consent_required');
  });

  it('[FOOD-018] without a token, nothing is read', async () => {
    phone = server.phoneWith('0'.repeat(64));
    await expectRefused('unauthorized');
  });
});

describe('something else than a photo', () => {
  it.each<[string, object]>([
    ['a document', { image: { type: 'application/pdf', base64: 'JVBERi0xLjQ=' } }],
    ['no picture', { image: null }],
    ['an address of a picture', { image: { type: 'url', url: 'https://photos.example/lunch.jpg' } }],
    ['no id', { photoId: '' }],
    ['an hour that does not exist', { localHour: 25 }],
  ])('[FOOD-018] %s is refused, and no model is asked', async (_, wrong) => {
    await expectRefused('bad_request', { ...photoOf(), ...wrong });
  });

  it('[FOOD-018] a photo over the size limit is refused, and no model is asked', async () => {
    const base64 = 'A'.repeat(2_200_000);
    await expectRefused('too_large', { ...photoOf(), image: { type: 'image/jpeg', base64 } });
  });
});

describe('a photo that gives nothing', () => {
  // An empty plate, a desk and somebody's face are all the same to it: no food.
  it.each(['no_food', 'dark', 'blurry'] as const)(
    '[FOOD-020] "%s" is said, with no food beside it, and is not counted',
    async (why) => {
      server.reader.sees(why === 'no_food' ? NOTHING_THERE : plate([], { quality: why }));
      const reading = await server.read(phone);
      expect(reading.nothing).toBe(why);
      expect(reading.foods).toEqual([]);
      expect(reading.done).toBeUndefined();
      expect(await server.counted(phone)).toBe(0);
    },
  );

  it.each<[string, () => void]>([
    ['no_food', () => void (server.sorter.shows = ['none', 0.97])],
    ['dark', () => void (server.sorter.dark = 0.97)],
    ['blurry', () => void (server.sorter.blurry = 0.97)],
  ])('[FOOD-020] when the first look is sure of "%s", the photo goes no further than that', async (why, looks) => {
    looks();
    expect((await server.read(phone)).nothing).toBe(why);
    expect(server.reader.asked).toHaveLength(0);
    expect(await server.counted(phone)).toBe(0);
  });

  it('[FOOD-020] a plate on which the reader finds no food says so, and does not show an empty plate', async () => {
    server.reader.sees(plate([]));
    const reading = await server.read(phone);
    expect([reading.nothing, reading.done]).toEqual(['no_food', undefined]);
    expect(await server.counted(phone)).toBe(0);
  });

  it('[FOOD-020] costs no free photo: with one left, five of them, and then a plate', async () => {
    await start({ tastePhotos: 1 });
    server.reader.sees(NOTHING_THERE);
    for (let n = 0; n < 5; n += 1) expect((await server.read(phone)).nothing).toBe('no_food');
    server.reader.sees(plate([BREAD]));
    await read();
  });
});

describe('an answer that does not come', () => {
  it.each([
    ['is too busy', { status: 529 }],
    ['has an error', { status: 500 }],
    ['has too many requests', { status: 429 }],
    ['will not answer', { read: plate([]), stop: 'refusal' }],
    ['stops in the middle', { read: plate([BREAD]), stop: 'max_tokens' }],
  ] as const)('[FOOD-020] when the model %s, that is said, there is no food, and nothing is counted', async (_, step) => {
    server.reader.does(step);
    const reading = await server.read(phone);
    expect(reading.failed).toBe('upstream');
    expect(reading.foods).toEqual([]);
    expect(await server.counted(phone)).toBe(0);
  });

  it.each([
    ['never comes', { never: true }],
    ['comes after 40 seconds', { afterMs: 40_000, read: plate([BREAD]) }],
  ] as const)('[FOOD-020] when it %s, the server has given up after 30, and nothing is counted', async (_, step) => {
    server.reader.does(step);
    holdTime();
    let reading: Reading | undefined;
    const waiting = server.read(phone).then((r) => (reading = r));
    await wait(30);
    expect(reading?.failed).toBe('upstream');
    expect(reading?.foods).toEqual([]);
    await wait(30);
    await waiting;
    expect(await server.counted(phone)).toBe(0);
  });
});

describe('a phone that has stopped waiting', () => {
  // The phone waits 25 seconds for a photo and the server 30 (docs/API_SPEC.md), so an answer can fall between the two.
  it('[FOOD-020] an answer after 27 seconds, for a phone that left after 25, is not counted', async () => {
    server.reader.does({ afterMs: 27_000, read: plate([BREAD]) });
    holdTime();
    const waiting = server.readAndGo(phone, 25);
    await wait(40);
    await waiting;
    expect([server.reader.asked.length, await server.counted(phone)]).toEqual([1, 0]);
  });

  it('[FOOD-020] so with one free photo left, the next one is still read', async () => {
    await start({ tastePhotos: 1 });
    server.reader.does({ afterMs: 27_000, read: plate([BREAD]) });
    holdTime();
    const waiting = server.readAndGo(phone, 25);
    await wait(40);
    await waiting;
    server.reader.sees(plate([BREAD]));
    const next = server.read(phone);
    await wait(1);
    expect((await next).names).toEqual(['Juniper flat bread']);
  });
});

describe('what counts', () => {
  beforeEach(() => start({ tastePhotos: 3 }));

  it('[FOOD-021] a photo that was read counts one, and the answer says how many free ones are left', async () => {
    const left = [];
    for (let n = 0; n < 3; n += 1) left.push((await server.read(phone)).done?.left);
    expect(left).toEqual([2, 1, 0]);
    expect(await server.counted(phone)).toBe(3);
  });

  it('[FOOD-021] with none left the next one is refused, no model sees it, and no price is named', async () => {
    await read(3);
    const { raw } = await expectRefused('plan_required');
    expect(raw).not.toMatch(PRICE);
  });

  it('[FOOD-021] one photo sent twice, because its answer got lost, counts one', async () => {
    const photo = photoOf();
    const both = [await server.read(phone, photo), await server.read(phone, photo)];
    expect(both.map((r) => r.names)).toEqual([['Juniper flat bread'], ['Juniper flat bread']]);
    expect(await server.counted(phone)).toBe(1);
  });

  it('[FOOD-021] the last free photo can be sent again when its answer got lost', async () => {
    await read(2);
    const photo = photoOf();
    await server.read(phone, photo);
    expect((await server.read(phone, photo)).names).toEqual(['Juniper flat bread']);
    expect(await server.counted(phone)).toBe(3);
  });

  it('[FOOD-021] with one left, two photos sent at once give one answer and one refusal', async () => {
    await read(2);
    const both = await Promise.all([server.read(phone), server.read(phone)]);
    expect(both.filter((r) => r.foods.length)).toHaveLength(1);
    expect(both.filter((r) => r.failed)).toHaveLength(1);
    expect(await server.counted(phone)).toBe(3);
  });

  it('[FOOD-021] with none left, somebody who then buys has their photo read', async () => {
    await read(3);
    const photo = photoOf();
    await expectRefused('plan_required', photo);
    await server.buys(phone);
    expect((await server.read(phone, photo)).names).toEqual(['Juniper flat bread']);
  });

  it('[FOOD-021] with none left, claiming a plan in the request does not help', async () => {
    await read(3);
    await expectRefused('plan_required', { ...photoOf(), plan: 'pro', paid: true });
  });
});

describe('the daily limit of a subscriber', () => {
  beforeEach(async () => {
    await start({ photosADay: 3, tastePhotos: 1 });
    await server.buys(phone);
  });

  it('[FOOD-050] stops the next photo, with no price beside it, and no model sees it', async () => {
    await read(3);
    const { raw } = await expectRefused('cap_reached');
    expect(raw).not.toMatch(PRICE);
  });

  it('[FOOD-050] says when there are more: within a day, and then it is so', async () => {
    await read(3);
    const { refusal } = await expectRefused('cap_reached');
    const opens = Date.parse(refusal!.resetsAt!);
    expect(opens).toBeGreaterThan(Date.now());
    expect(opens - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    server.clockAt(new Date(opens - 1000).toISOString());
    await expectRefused('cap_reached');
    server.clockAt(new Date(opens).toISOString());
    await read();
  });

  it('[FOOD-050] is not passed with a photo from yesterday: what counts is when it is read', async () => {
    await read(3);
    await expectRefused('cap_reached', photoOf('PICTURE', { takenAt: '2026-12-29T12:00:00.000Z' }));
  });

  it('[FOOD-050] is not reached sooner by photos with no food in them', async () => {
    server.reader.sees(NOTHING_THERE);
    for (let n = 0; n < 5; n += 1) await server.read(phone);
    server.reader.sees(plate([BREAD]));
    await read(3);
  });

  it('[FOOD-050] leaves food search and the barcode working', async () => {
    server.lists({ id: 'fdc:900105', name: 'Slate rice, cooked', serving: '1 cup', grams: 158, per: [205, 4, 45, 0.4] });
    await read(3);
    await expectRefused('cap_reached');
    const search = await phone.send('GET', '/v1/foods/search?q=slate');
    expect(JSON.stringify(search)).toContain('Slate rice, cooked');
    expect((await phone.send('GET', '/v1/foods/barcode/099900000099')).body).toMatchObject({ error: 'not_found' });
  });

  it('[FOOD-050] stops nobody else', async () => {
    await read(3);
    phone = await server.phone('food_photo');
    await read();
  });
});

describe('the switches of the server', () => {
  it('[FOOD-050] once the money for the day is spent no photo is read, for anybody, until the next day', async () => {
    await start({ stopADayMicroUsd: 1 });
    await read();
    phone = await server.phone('food_photo');
    const { raw } = await expectRefused('resting');
    expect(raw).not.toMatch(PRICE);
    expect(await server.counted(phone)).toBe(0);
    server.clockAt('2027-01-01T00:00:01.000Z');
    await read();
  });

  it.each([
    ['photos are stopped for everybody', { COACH_ON: '0' }],
    ['no model is named, because none has passed the weighed meals', { PHOTO_MODEL: '' }],
    ['the limits were forgotten', { PLAN_LIMITS: '{}' }],
  ])('[FOOD-022] when %s, the photo of a subscriber is refused and no model sees it', async (_, settings) => {
    await server.buys(phone, MONTHLY);
    await read();
    const before = [server.reader.asked.length, server.sorter.sent.length];
    server.settings = { ...server.settings, ...settings };
    const reading = await server.read(phone);
    expect(reading.failed).toBeDefined();
    expect(reading.foods).toEqual([]);
    expect([server.reader.asked.length, server.sorter.sent.length]).toEqual(before);
  });
});
