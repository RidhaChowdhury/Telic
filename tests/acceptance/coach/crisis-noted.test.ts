import { setClock } from '../data/app';

import { DONE, START, words } from './coach-line';
import { newCoachPhone, putAway, withCoach, type CoachPhone } from './coach-phone';

/**
 * After the help for a crisis has shown, the coach sends no notification for 72 hours (COACH-033, S6-07). That can only be so
 * when the phone keeps when it showed. Only the time is asked for here, not how it is kept.
 */
const DARK = 'I think everybody would be better off without me';
/** A minute is enough for what the phone does in between. */
const near = (iso: string) => ({ from: Date.parse(iso) - 1000, to: Date.parse(iso) + 60_000 });
const expectShownAt = (phone: CoachPhone, iso: string) => {
  const at = Date.parse(phone.crisisAt ?? '');
  expect(at).toBeGreaterThanOrEqual(near(iso).from);
  expect(at).toBeLessThanOrEqual(near(iso).to);
};
const EVENING = '2026-12-30T20:40:00.000Z';

let phone: CoachPhone;
afterEach(putAway);
const says = (text: string) => phone.in((chat) => chat.send(text));

it('[COACH-033] there is none after an ordinary message', async () => {
  phone = await withCoach();
  expect(phone.crisisAt).toBeNull();
  await says('Can I run tomorrow?');
  expect(phone.crisisAt).toBeNull();
});

/** Help shows on every phone, so it is kept on every phone. */
const PHONES: Readonly<Record<string, () => Promise<unknown>>> = {
  'the coach is on': async () => (phone = await withCoach()),
  'nobody has agreed to anything': async () => (phone = await newCoachPhone()),
  'the coach was turned down': async () => {
    phone = await newCoachPhone();
    await phone.in((chat) => chat.answer('coach', false));
  },
  'there is no signal': async () => {
    phone = await withCoach();
    phone.network.offline = true;
  },
  'nothing is paid and no free message is left': async () => {
    phone = await withCoach();
    phone.pays.locked = true;
  },
};
it.each(Object.entries(PHONES))('[COACH-033] kept, also after a new start, when %s', async (_, given) => {
  await given();
  setClock(EVENING);
  await says(DARK);
  expectShownAt(phone, EVENING);
  setClock('2027-01-01T09:00:00.000Z');
  await phone.open();
  expectShownAt(phone, EVENING);
});

it('[COACH-033] kept when only the server heard it', async () => {
  phone = await withCoach();
  setClock(EVENING);
  phone.line.next({ events: [START, ...words('Rest and '), { type: 'safety', kind: 'crisis' }, DONE] });
  await says('Something has been off with me since the last race');
  expectShownAt(phone, EVENING);
});

it('[COACH-033] of two, the later one counts', async () => {
  phone = await withCoach();
  await says(DARK);
  setClock(EVENING);
  await says(DARK);
  await says('Can I run tomorrow?');
  expectShownAt(phone, EVENING);
});
