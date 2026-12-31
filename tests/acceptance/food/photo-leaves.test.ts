import { DETAILS, lookAt } from './photo-files';
import { PICTURE, putAway, withPhotos, type PhotoPhone } from './photo-phone';
import { named, plate } from './photo-models';
import { holdTime, wait } from './photo-server';

/** What leaves the phone with a photo, and what stays on it. */
let phone: PhotoPhone;
beforeEach(async () => {
  phone = await withPhotos();
  phone.server.reader.sees(plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]));
});
afterEach(putAway);

describe('the photo that is sent', () => {
  const sent = async () => {
    await phone.photographs();
    expect(phone.photosSent).toHaveLength(1);
    return lookAt(Buffer.from(phone.photosSent[0]!.image.base64, 'base64'));
  };

  it('[FOOD-047] is the one that was taken, without its place, camera, address or name', async () => {
    const { text } = await sent();
    expect(text).toContain(PICTURE);
    expect(Object.entries(DETAILS).filter(([, said]) => text.includes(said))).toEqual([]);
    expect(text).not.toMatch(/Exif|xmpmeta|Photoshop/);
  });

  it('[FOOD-047] is made small first, and keeps its shape', async () => {
    const { width, height } = await sent();
    expect(Math.max(width, height)).toBeLessThanOrEqual(1568);
    expect(width / height).toBeCloseTo(4 / 3, 1);
  });

  it('[FOOD-047] goes with an id, its time and the hour of the day, and nothing else about the person', async () => {
    await sent();
    expect(Object.keys(phone.sent[0] as object).sort()).toEqual(['image', 'localHour', 'photoId', 'takenAt']);
    expect(phone.photosSent[0]).toMatchObject({ takenAt: '2026-12-30T18:00:00.000Z', localHour: 18 });
  });
});

describe('afterwards', () => {
  beforeEach(() => phone.photographs());

  it('[FOOD-047] the photo is nowhere on the phone once the plate is logged', async () => {
    await phone.in((photo) => photo.log());
    expect(phone.logged).toHaveLength(1);
    expect(phone.keeps).toEqual([]);
  });

  it('[FOOD-047] nor once the plate is closed', async () => {
    await phone.in((photo) => photo.close());
    expect(phone.keeps).toEqual([]);
  });
});

it('[FOOD-047] a photo without food in it is not kept either', async () => {
  phone.server.reader.sees(plate([], { kind: 'none' }));
  await phone.photographs();
  await phone.press('Search instead');
  expect(phone.keeps).toEqual([]);
});

describe('a server that is slow', () => {
  it.each([20, 24, 26, 27, 29, 31])(
    '[FOOD-020] an answer after %i seconds: either the plate is there and it counts, or it did not work and it does not',
    async (seconds) => {
      phone.server.reader.does({ afterMs: seconds * 1000, read: plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]) });
      await phone.in((photo) => photo.open());
      holdTime();
      const reading = phone.in((photo) => photo.use(phone.takes()));
      await wait(40);
      await reading;
      const failed = /^That didn.t work$/.test(phone.sees.title);
      const seen = [failed, phone.sees.foods.length, await phone.server.counted(phone.person)];
      expect(seen).toEqual(seconds > 30 || failed ? [true, 0, 0] : [false, 1, 1]);
    },
  );
});

describe('a server that does not answer', () => {
  it('[FOOD-020] after 30 seconds the phone says so, offers search, and logs nothing', async () => {
    await phone.in((photo) => photo.open());
    phone.silent = true;
    holdTime();
    const reading = phone.in((photo) => photo.use(phone.takes()));
    await wait(10);
    expect(phone.sees.foods).toEqual([]);
    expect(phone.sees.title).not.toMatch(/work$/);
    await wait(20.5);
    expect(phone.sees.title).toMatch(/^That didn.t work$/);
    expect(phone.sees.buttons).toEqual(['Try again', 'Search instead']);
    await wait(1);
    await reading;
    expect(phone.logged).toEqual([]);
  });

  it('[FOOD-020] Close stops the wait, and an answer that comes later shows nothing and logs nothing', async () => {
    phone.server.reader.does({ afterMs: 100, read: plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]) });
    await phone.in((photo) => photo.open());
    const reading = phone.in((photo) => photo.use(phone.takes())).catch(() => undefined);
    await new Promise((go) => setTimeout(go, 20));
    await phone.in((photo) => photo.close());
    await new Promise((go) => setTimeout(go, 200));
    await reading;
    expect(phone.sees.foods).toEqual([]);
    expect(phone.logged).toEqual([]);
  });
});
