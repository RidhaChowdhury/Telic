import { PLATE, proposed, proposes } from './coach-cards';
import { newCoachPhone, putAway, withCoach, wordsIn, type CoachPhone } from './coach-phone';

/** A picture of nothing. Taking it, and making it small without its place in it, happens before the chat gets it. */
const PHOTO = { type: 'image/jpeg', base64: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMC' } as const;

let phone: CoachPhone;
beforeEach(async () => {
  phone = await withCoach();
});
afterEach(putAway);

const takes = (text?: string) => phone.in((chat) => chat.sendPhoto(PHOTO, text));
const allows = (yes: boolean) => phone.in((chat) => chat.answer('food_photo', yes));
const pictures = () => phone.line.messages.filter((t) => t.image).map((t) => t.image);

describe('the first photo', () => {
  it('[COACH-034] is asked about first, and does not leave the phone', async () => {
    await takes('My lunch');
    const { kind, title, yes, no } = phone.sees.question!;
    expect([kind, title, yes, no]).toEqual(['food_photo', 'Send photos to the coach?', 'Allow photos', 'Not now']);
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.line.turns).toEqual([]);
  });

  it('[COACH-034] goes once after Allow photos, and the next one is not asked about', async () => {
    await takes('My lunch');
    await allows(true);
    expect(pictures()).toEqual([PHOTO]);
    await takes('My dinner');
    expect(phone.sees.question).toBeNull();
    expect(pictures()).toEqual([PHOTO, PHOTO]);
  });

  it('[COACH-034] after Not now no photo ever goes, and words still do', async () => {
    await takes('My lunch');
    await allows(false);
    await phone.in((chat) => chat.sendWaiting());
    await phone.in((chat) => chat.send('I had beans'));
    expect(pictures()).toEqual([]);
    expect(phone.line.messages.map((t) => t.text)).toContain('I had beans');
  });

  it('[COACH-034] needs the yes to the coach as well', async () => {
    putAway();
    phone = await newCoachPhone();
    await takes('My lunch');
    await allows(true);
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.line.turns).toEqual([]);
    expect(phone.sees.question?.kind).toBe('coach');
  });
});

describe('the foods on it', () => {
  const foods = () => phone.holds('food').map((f) => f.item.name);

  beforeEach(async () => {
    phone.line.next(proposes(PLATE));
    await takes('My lunch');
    await allows(true);
  });

  it('[COACH-034] are listed as estimates, each with a tick, and nothing is logged', () => {
    const { rows, done } = phone.card(PLATE.id);
    expect(rows.filter((r) => r.ticked !== null).map((r) => r.ticked)).toEqual([true, true, true]);
    for (const name of ['Copper beans', 'Flat bread', 'Meadow yogurt'])
      expect(rows.some((r) => r.ticked && r.text.includes(name))).toBe(true);
    expect(wordsIn(phone.sees.messages.find((m) => m.card)!)).toMatch(/estimate/i);
    expect(done).toBe(false);
    expect(foods()).toEqual([]);
  });

  it('[COACH-034] the button logs the ones that are ticked, and no other', async () => {
    await phone.in((chat) => chat.tick(PLATE.id, 1, false));
    expect(foods()).toEqual([]);
    expect(phone.card(PLATE.id).button).toMatch(/log 2 foods/i);
    await phone.in((chat) => chat.press(PLATE.id));
    expect(foods()).toEqual(['Copper beans', 'Meadow yogurt']);
  });

  it('[COACH-034] with no tick left, the button logs nothing', async () => {
    for (const place of [0, 1, 2]) await phone.in((chat) => chat.tick(PLATE.id, place, false));
    await phone.in((chat) => chat.press(PLATE.id));
    expect(foods()).toEqual([]);
  });

  it('[COACH-034] a tick taken away and set again counts', async () => {
    await phone.in((chat) => chat.tick(PLATE.id, 2, false));
    await phone.in((chat) => chat.tick(PLATE.id, 2, true));
    await phone.in((chat) => chat.press(PLATE.id));
    expect(foods()).toEqual(['Copper beans', 'Flat bread', 'Meadow yogurt']);
  });
});

it('[COACH-034] one food of a card in words is logged as it says', async () => {
  await proposed(phone, { ...PLATE, after: PLATE.after.slice(0, 1), before: PLATE.before.slice(0, 1) });
  await phone.in((chat) => chat.press(PLATE.id));
  expect(phone.holds('food').map((f) => [f.item.name, f.item.perServing.kcal])).toEqual([['Copper beans', 640]]);
});
