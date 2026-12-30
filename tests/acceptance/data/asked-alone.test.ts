import { KINDS, RECORDS } from '@/contracts/records';
import { CONSENTS, type ConsentKind } from '@/contracts/consent';
import { coachMayRead, mustAsk, sentToTelic } from '@/state/consent';
import { EMPTY_LOG, syncable } from '@/state/logStore';

import { BACKUP, DAY_ACTIONS, aDay } from './a-day';
import { newPhone } from './app';
import { emptyD1 } from './d1';
import { listenTo } from './listen';
import { stopTheClock } from './server';
import { answer, flip } from './switches';

/**
 * DATA-005, the rules behind the screens: photos, places, and later routes, medicine and cycle are each asked for by
 * themselves. `mustAsk` says whether a feature has to show its question first. The flow accept/privacy.yml proves the
 * question for photos. That the camera and the first place ask before anything else is proven where they are built:
 * FOOD-045 (S7-03) and the places page (S4-13). Until then DATA-005 is not done.
 */
const ALL = Object.keys(CONSENTS) as ConsentKind[];
const backedUp = () => answer(aDay(), BACKUP, true, '09:00');
const switches = (s = EMPTY_LOG) => Object.fromEntries(sentToTelic(s).map((row) => [row.kind, row.on]));

describe('the first photo or place', () => {
  it('[DATA-005] a photo is asked for on a phone that said yes to nothing', () => {
    expect(mustAsk(EMPTY_LOG, 'food_photo')).toBe(true);
  });

  it('[DATA-005] a photo is still asked for after a yes to backup and to the coach', () => {
    expect(mustAsk(answer(backedUp(), ['coach'], true, '09:30'), 'food_photo')).toBe(true);
  });

  it('[DATA-005] a place is still asked for after a yes to backup', () => {
    expect(mustAsk(backedUp(), 'places')).toBe(true);
  });

  it('[DATA-005] a place is not asked for while nothing is backed up, because it goes nowhere', () => {
    expect(mustAsk(aDay(), 'places')).toBe(false);
  });

  it('[DATA-005] after a yes the same thing is not asked again', () => {
    const s = answer(backedUp(), ['food_photo', 'places'], true, '10:00');
    expect(mustAsk(s, 'food_photo')).toBe(false);
    expect(mustAsk(s, 'places')).toBe(false);
  });

  it('[DATA-005] photos switched off are asked for again the next time', () => {
    const on = answer(EMPTY_LOG, ['food_photo'], true, '10:00');
    expect(mustAsk(answer(on, ['food_photo'], false, '11:00'), 'food_photo')).toBe(true);
  });
});

describe('a yes to one kind', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('[DATA-005] a yes to photos sends nothing that was logged', async () => {
    stopTheClock();
    const phone = await newPhone(emptyD1());
    await phone.signIn('000000.test');
    await phone.does(...DAY_ACTIONS);
    await flip(phone, ['food_photo'], true, '10:00');
    const heard = listenTo(phone);
    await phone.sync();
    const told = heard.map((r) => r.text).join('\n');
    expect(['Overnight oats', 'drink-1', 'Back squat', '81.4', 'check:'].filter((w) => told.includes(w))).toEqual([]);
    // The server refuses a photo without the yes, so it has to hear of it.
    expect(heard.find((r) => r.method === 'PUT')?.body).toContain('food_photo');
  });

  it.each([...BACKUP, 'food_photo'] as const)('[DATA-005] a yes to %s turns on that switch alone', (kind) => {
    expect(switches(answer(EMPTY_LOG, [kind], true, '10:00'))).toEqual({ ...switches(), [kind]: true });
  });

  it('[DATA-005] a yes is kept with its date and the version of the text that was shown', () => {
    const { consents } = answer(EMPTY_LOG, ['food_photo'], true, '10:00');
    expect(Object.keys(consents)).toEqual(['food_photo']);
    expect(consents.food_photo).toMatchObject({ granted: true, at: '2026-12-30T10:00:00.000Z' });
    expect(consents.food_photo?.wording).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it('[DATA-005] a yes to the coach does not let it read the places, which are asked for by themselves', () => {
    expect(coachMayRead(answer(aDay(), ['coach'], true, '10:00'), 'gym')).toBe(false);
  });

  it.each(KINDS.filter((k) => !RECORDS[k].coach))('[DATA-005] a yes to everything does not let the coach read %s', (kind) => {
    expect(coachMayRead(answer(aDay(), ALL, true, '10:00'), kind)).toBe(false);
  });
});

describe('a no to one kind', () => {
  it('[DATA-005] a no to photos and places leaves the backup as it was', () => {
    const s = answer(backedUp(), ['food_photo', 'places'], false, '10:00');
    expect(syncable(s)).toEqual(syncable(backedUp()));
    expect(switches(s)).toEqual(switches(backedUp()));
  });
});

/** Which rows places, routes and medicine get is a question for the owner (docs/build/BLOCKED.md). No test decides it. */
it('[DATA-005] each kind of the backup and food photos has a switch of its own', () => {
  expect(Object.keys(switches())).toEqual(expect.arrayContaining([...BACKUP, 'food_photo']));
});
