import { Me } from '@/contracts/api/payloads';

import { newPhotoPhone, putAway, wordsOn, type PhotoPhone } from './photo-phone';
import { named, plate } from './photo-models';

/** Before the first photo, one page says who sees it. */
let phone: PhotoPhone;
beforeEach(async () => {
  phone = await newPhotoPhone();
  phone.camera.state = 'not asked';
  phone.server.reader.sees(plate([named('Juniper flat bread', 80, [260, 9, 50, 2])]));
});
afterEach(putAway);

const tapsTheCamera = () => phone.in((photo) => photo.open());

it('[FOOD-045] the camera button first brings a page, not the camera and not Apple’s question about it', async () => {
  await tapsTheCamera();
  expect(phone.sees.camera).toBe(false);
  expect(phone.camera.asked).toBe(0);
  expect(phone.sees.buttons).toEqual(['Continue', 'Not now']);
});

it('[FOOD-045] it says who gets the photo, and that nobody keeps it', async () => {
  await tapsTheCamera();
  const said = wordsOn(phone.sees);
  expect(said).toMatch(/Anthropic/);
  expect(said).toMatch(/Cloudflare/);
  expect(said).toMatch(/(not|never|isn.t|nobody|no one)\b.{0,20}\b(kept|keeps?|stored?|saved?)\b/i);
});

it('[FOOD-045] nothing leaves the phone before Continue, and no yes is noted', async () => {
  const before = phone.tried.length;
  await tapsTheCamera();
  expect(phone.tried.slice(before)).toEqual([]);
  expect(phone.log.consents.food_photo?.granted ?? false).toBe(false);
});

it('[FOOD-045] Not now goes back to search, with nothing sent and the camera never asked for', async () => {
  const before = phone.tried.length;
  await tapsTheCamera();
  await phone.press('Not now');
  expect(phone.sees.goesTo).toBe('search');
  expect(phone.sees.camera).toBe(false);
  expect(phone.camera.asked).toBe(0);
  expect(phone.tried.slice(before).filter((call) => call.includes('photo'))).toEqual([]);
});

it('[FOOD-045] after Not now, the next tap on the camera button asks again', async () => {
  await tapsTheCamera();
  await phone.press('Not now');
  await tapsTheCamera();
  expect(phone.sees.buttons).toEqual(['Continue', 'Not now']);
  expect(phone.sees.camera).toBe(false);
});

it('[FOOD-045] closing the page is not a yes', async () => {
  await tapsTheCamera();
  await phone.in((photo) => photo.close());
  await tapsTheCamera();
  expect(phone.sees.buttons).toEqual(['Continue', 'Not now']);
});

it('[FOOD-045] Continue opens the camera, after Apple’s question', async () => {
  await tapsTheCamera();
  await phone.press('Continue');
  expect(phone.camera.asked).toBe(1);
  expect(phone.sees.camera).toBe(true);
});

it('[FOOD-045] the yes is kept on the server with its time and its wording, before the first photo gets there', async () => {
  await tapsTheCamera();
  await phone.press('Continue');
  await phone.in((photo) => photo.use(phone.takes()));
  expect(phone.sees.foods).toHaveLength(1);
  const { consents } = Me.parse((await phone.person.send('GET', '/v1/me')).body);
  const yes = consents.filter((c) => c.kind === 'food_photo');
  expect(yes).toEqual([{ kind: 'food_photo', granted: true, at: '2026-12-30T18:00:00.000Z', wording: expect.any(String) }]);
  expect(yes[0]!.wording).not.toBe('');
});

it('[FOOD-045] is asked once: the second photo goes straight to the camera, also after the app was closed', async () => {
  await tapsTheCamera();
  await phone.press('Continue');
  await phone.in((photo) => photo.close());
  await phone.open();
  await tapsTheCamera();
  expect(phone.sees.camera).toBe(true);
});

it('[FOOD-045] is asked again after the switch in Settings was turned off, and nothing is sent until then', async () => {
  await tapsTheCamera();
  await phone.press('Continue');
  await phone.in((photo) => photo.close());
  await phone.answer(false, ['food_photo']);
  await tapsTheCamera();
  expect(phone.sees.camera).toBe(false);
  expect(phone.sees.buttons).toEqual(['Continue', 'Not now']);
});

it('[FOOD-018] with the camera refused it says so, and a photo from the library is still read', async () => {
  phone.camera.answers = 'off';
  await tapsTheCamera();
  await phone.press('Continue');
  expect(phone.sees.camera).toBe(false);
  expect(phone.sees.title).toBe('Camera is off for Telic');
  expect(phone.sees.buttons).toEqual(['Open Settings', 'Choose a photo', 'Search instead']);
  await phone.in((photo) => photo.use(phone.takes()));
  expect(phone.sees.foods.map((f) => f.name)).toEqual(['Juniper flat bread']);
});
