import { DETAILS } from './photo-files';
import { newPhotoPhone, PICTURE, putAway, withPhotos, type PhotoPhone } from './photo-phone';
import { named, plate } from './photo-models';

/**
 * A photo taken with no signal. FOOD-019 holds here too: a kept photo is read when the signal is back, and it is logged, at the
 * time it was taken, once the person has seen the plate and tapped Log.
 */
const KEEP = 'Read it when I’m back online';
const TAKEN = '2026-12-30T18:00:00.000Z';
const NOON = '2026-12-31T12:00:00.000Z';

let phone: PhotoPhone;
beforeEach(async () => {
  phone = await withPhotos();
  phone.server.reader.sees(plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]));
  phone.network.offline = true;
});
afterEach(putAway);

const keeps = async (what: Parameters<PhotoPhone['photographs']>[0] = {}) => {
  await phone.photographs(what);
  await phone.press(KEEP);
};
const signalComesBack = () => {
  phone.network.offline = false;
  return phone.comesToTheFront();
};
const logsTheFirst = async () => {
  await phone.in((photo) => photo.openWaiting(0));
  expect(phone.sees.foods).toHaveLength(1);
  await phone.in((photo) => photo.log());
};

it('[FOOD-051] with no signal it says so, and offers to keep the photo or to search', async () => {
  await phone.photographs();
  expect(phone.sees.title).toMatch(/^You.re offline$/);
  expect(phone.sees.buttons).toEqual([KEEP, 'Search instead']);
  expect(phone.logged).toEqual([]);
});

it('[FOOD-051] a kept photo waits at the top of search', async () => {
  await keeps();
  expect(phone.sees.goesTo).toBe('search');
  expect(phone.sees.waiting).toHaveLength(1);
});

it('[FOOD-051] Search instead keeps nothing', async () => {
  await phone.photographs();
  await phone.press('Search instead');
  expect(phone.sees.goesTo).toBe('search');
  expect(phone.sees.waiting).toEqual([]);
  expect(phone.keeps).toEqual([]);
});

it('[FOOD-051] it still waits after the app was closed and iOS cleared the files it may clear', async () => {
  await keeps();
  phone.files.emptyCache();
  await phone.open();
  expect(phone.sees.waiting).toHaveLength(1);
  await signalComesBack();
  await logsTheFirst();
  expect(phone.logged).toHaveLength(1);
});

it('[FOOD-051] it is read when the signal is back, and not logged by itself', async () => {
  await keeps();
  await signalComesBack();
  expect(phone.sent).toHaveLength(1);
  expect(phone.logged).toEqual([]);
  expect(phone.sees.waiting).toHaveLength(1);
});

it('[FOOD-051] it is logged at the time and on the day it was taken, not when it was read', async () => {
  phone.server.clockAt('2026-12-30T23:50:00.000Z');
  await keeps();
  phone.server.clockAt(NOON);
  await signalComesBack();
  await logsTheFirst();
  const [entry] = phone.logged;
  expect(Date.parse(entry!.at)).toBe(Date.parse('2026-12-30T23:50:00.000Z'));
  expect(entry!.day).toBe('2026-12-30');
});

it('[FOOD-051] once logged it waits no more, and the photo is gone from the phone', async () => {
  await keeps();
  await signalComesBack();
  await logsTheFirst();
  expect(phone.sees.waiting).toEqual([]);
  expect(phone.keeps).toEqual([]);
  await phone.open();
  expect(phone.sees.waiting).toEqual([]);
});

it('[FOOD-051] it is sent once, however often the app comes to the front', async () => {
  await keeps();
  await signalComesBack();
  await phone.comesToTheFront();
  await phone.comesToTheFront();
  await logsTheFirst();
  expect(phone.sent).toHaveLength(1);
});

it('[FOOD-051] an answer that got lost is asked for again, and counts one photo', async () => {
  await keeps();
  phone.losesAnswers = 1;
  await signalComesBack();
  await phone.comesToTheFront();
  await logsTheFirst();
  expect(await phone.server.counted(phone.person)).toBe(1);
  expect(phone.logged).toHaveLength(1);
});

it('[FOOD-051] several wait in their order, and each is logged at its own time', async () => {
  const times = [TAKEN, '2026-12-30T19:30:00.000Z'];
  for (const time of times) {
    phone.server.clockAt(time);
    await keeps();
  }
  expect(phone.sees.waiting).toHaveLength(2);
  phone.server.clockAt(NOON);
  await signalComesBack();
  await logsTheFirst();
  await logsTheFirst();
  expect(phone.logged.map((e) => new Date(e.at).toISOString()).sort()).toEqual(times);
});

it('[FOOD-051] five wait at most, and the first of them is still there', async () => {
  await keeps({ shows: `${PICTURE} 1` });
  for (let n = 2; n <= 6; n += 1) {
    await phone.photographs({ shows: `${PICTURE} ${n}` });
    if (phone.sees.buttons.includes(KEEP)) await phone.press(KEEP);
    await phone.in((photo) => photo.close());
  }
  expect(phone.sees.waiting).toHaveLength(5);
  expect(phone.files.showing(`${PICTURE} 1`)).not.toEqual([]);
});

it('[FOOD-051] a photo that waited over 7 days is gone, and was never sent', async () => {
  await keeps();
  phone.server.clockAt('2027-01-06T17:59:00.000Z');
  await phone.open();
  expect(phone.sees.waiting).toHaveLength(1);
  phone.server.clockAt('2027-01-06T18:01:00.000Z');
  await phone.open();
  expect(phone.sees.waiting).toEqual([]);
  expect(phone.keeps).toEqual([]);
  await signalComesBack();
  expect(phone.sent).toEqual([]);
});

it('[FOOD-051] a photo without food says so when it is opened, and logs nothing', async () => {
  phone.server.reader.sees(plate([], { kind: 'none' }));
  await keeps();
  await signalComesBack();
  await phone.in((photo) => photo.openWaiting(0));
  expect(phone.sees.title).toBe('No food in this photo');
  expect(phone.logged).toEqual([]);
});

it('[FOOD-051] is not sent after the person took back their yes to photos', async () => {
  await keeps();
  await phone.answer(false, ['food_photo']);
  await signalComesBack();
  expect(phone.sent).toEqual([]);
  expect(phone.logged).toEqual([]);
});

it('[FOOD-051] a yes that was given with no signal reaches the server before the photo does', async () => {
  putAway();
  phone = await newPhotoPhone();
  phone.server.reader.sees(plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]));
  phone.network.offline = true;
  await phone.in((photo) => photo.open());
  await phone.press('Continue');
  await phone.in((photo) => photo.use(phone.takes()));
  await phone.press(KEEP);
  await signalComesBack();
  await logsTheFirst();
  expect(phone.logged).toHaveLength(1);
});

it('[FOOD-047] what waits on the phone says nothing any more about where and with what it was taken', async () => {
  await keeps();
  phone.files.emptyCache();
  const waiting = phone.files.showing(PICTURE);
  expect(waiting).toHaveLength(1);
  const text = Buffer.from(phone.files.get(waiting[0]!)).toString('latin1');
  expect(Object.values(DETAILS).filter((said) => text.includes(said))).toEqual([]);
});

it('[FOOD-021] with no free photo left, a photo that waits is not sent and not lost', async () => {
  putAway();
  phone = await withPhotos({ tastePhotos: 1 });
  phone.server.reader.sees(plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]));
  phone.network.offline = true;
  await keeps();
  await keeps();
  await signalComesBack();
  await logsTheFirst();
  await phone.comesToTheFront();
  expect(await phone.server.counted(phone.person)).toBe(1);
  expect(phone.sees.waiting).toHaveLength(1);
});
