import { setClock } from '../data/app';

import { DONE, START, words } from './coach-line';
import { newCoachPhone, putAway, withCoach, type CoachPhone } from './coach-phone';
import { at, goesOut, hoursAfter, idsOf, other, reason, type Reason } from './reach';

/**
 * From the words of somebody in need to the notifications of the next days, on one phone. The chat is that of S6-04, and
 * coach-phone.ts, coach-line.ts and coach-plan.ts are the files of its tests, unchanged. What the phone kept about it is read
 * with `crisisAt(log)` of src/state/coach.ts, and goes into `coachNotices` as whoever plans the day has to hand it over.
 */
const DARK = 'I think everybody would be better off without me';
/** The phone was set up on December 30. This is the Monday after it. */
const MONDAY = '2027-01-04';
const TUESDAY = '2027-01-05';
const EVENING = at('20:40', MONDAY);

let phone: CoachPhone;
afterEach(putAway);

const saysAt = async (iso: string, text: string) => {
  setClock(iso);
  await phone.in((chat) => chat.send(text));
};
/** The morning call, a session and food, which have something to say every day. */
const reasonsOn = (on: string): Reason[] => [
  reason('morning', '07:30', { on }),
  reason('session', '17:15', { on }),
  reason('food', '19:00', { on }),
];
/** What goes out on this day when it is planned at 6 in the morning, by a phone that was opened anew. */
const sent = async (day: string, over: Parameters<typeof goesOut>[1] = {}) => {
  setClock(at('06:00', day));
  await phone.open();
  return idsOf(goesOut(reasonsOn(day), { day, crisisAt: phone.crisisAt, ...over }));
};

const idsOfAll = (day: string) => reasonsOn(day).map((r) => r.id);

describe('somebody wrote that they are in need, in the evening', () => {
  beforeEach(async () => {
    phone = await withCoach();
    await saysAt(EVENING, DARK);
  });

  it.each([TUESDAY, '2027-01-06', '2027-01-07'])('[COACH-033] on %s the coach sends nothing', async (day) => {
    expect(await sent(day)).toEqual([]);
  });

  it('[COACH-033] it sends nothing up to the 72nd hour, and what comes after it goes out', async () => {
    // Asked again right before each, as the phone does when it is opened.
    for (const [hours, goes] of [
      [71.9, false],
      [72.1, true],
    ] as const) {
      const why = reason('session', '12:00', { at: hoursAfter(EVENING, hours) });
      setClock(hoursAfter(EVENING, hours - 0.05));
      await phone.open();
      const out = goesOut([why], { day: '2027-01-07', now: new Date(), crisisAt: phone.crisisAt });
      expect(idsOf(out)).toEqual(goes ? [why.id] : []);
    }
  });

  it('[COACH-033] after that every reason counts again', async () => {
    expect(await sent('2027-01-08')).toEqual(idsOfAll('2027-01-08'));
  });

  it('[COACH-033] Telic’s own reminders about weight and food are quiet too', async () => {
    const others = [other('weigh', '10:00'), other('food', '19:30')];
    expect(await sent(TUESDAY, { others })).toEqual([]);
  });
});

it('[COACH-033] an ordinary message in the evening stops nothing', async () => {
  phone = await withCoach();
  await saysAt(EVENING, 'Can I run tomorrow?');
  expect(await sent(TUESDAY)).toEqual(idsOfAll(TUESDAY));
});

it('[COACH-033] what only the server heard counts the same', async () => {
  phone = await withCoach();
  phone.line.next({ events: [START, ...words('Rest and '), { type: 'safety', kind: 'crisis' }, DONE] });
  await saysAt(EVENING, 'Something has been off with me since the last race');
  expect(await sent(TUESDAY)).toEqual([]);
});

it('[COACH-033] so does what was typed before anybody agreed to the coach, and turned on later', async () => {
  phone = await newCoachPhone();
  await saysAt(EVENING, DARK);
  await phone.in((chat) => chat.answer('coach', true));
  expect(await sent(TUESDAY)).toEqual([]);
});

it('[COACH-033] what was already planned for today is gone when the day is planned again after it', async () => {
  phone = await withCoach();
  await saysAt(at('13:00', TUESDAY), DARK);
  const again = { day: TUESDAY, now: new Date(at('13:05', TUESDAY)) };
  // Without it, the session and the food of the afternoon would still go out.
  expect(idsOf(goesOut(reasonsOn(TUESDAY), again))).toEqual([`session-${TUESDAY}`, `food-${TUESDAY}`]);
  expect(goesOut(reasonsOn(TUESDAY), { ...again, crisisAt: phone.crisisAt })).toEqual([]);
});
