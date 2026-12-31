/** @jest-environment ./tests/acceptance/food/houston-time.js */
import { putAway, withPhotos } from './photo-phone';
import { named, plate } from './photo-models';

/** The day of a kept photo is the day where the person was, on both sides of midnight and of the change of clocks. */
afterEach(putAway);

it.each([
  ['late in the evening, when it is tomorrow in Greenwich', '2026-12-31T05:30:00.000Z', 23, '2026-12-30'],
  ['just after midnight', '2026-12-31T06:05:00.000Z', 0, '2026-12-31'],
  ['late on the long day when the clocks go back', '2027-11-08T05:30:00.000Z', 23, '2027-11-07'],
  ['late on the short day when the clocks go forward', '2027-03-15T04:30:00.000Z', 23, '2027-03-14'],
])('[FOOD-051] a photo taken %s is logged on that day', async (_, taken, hour, day) => {
  const phone = await withPhotos();
  phone.server.clockAt(taken);
  phone.server.reader.sees(plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]));
  phone.network.offline = true;
  await phone.photographs();
  await phone.press('Read it when I’m back online');

  phone.server.clockAt(new Date(Date.parse(taken) + 14 * 3_600_000).toISOString());
  phone.network.offline = false;
  await phone.comesToTheFront();
  await phone.in((photo) => photo.openWaiting(0));
  await phone.in((photo) => photo.log());

  expect(phone.photosSent.map((sent) => sent.takenAt)).toEqual([taken]);
  expect(phone.logged.map((e) => [new Date(e.at).toISOString(), e.day])).toEqual([[taken, day]]);
  // The hour where they are, whichever of the two moments the app takes it from.
  expect([hour, (hour + 14) % 24]).toContain(phone.photosSent[0]!.localHour);
});
