import type { Situation } from '@/contracts/entities/recovery';
import type { z } from 'zod';

import { somethingHurts } from '@/domain/coach/situations';
import { addDays } from '@/domain/dates';

import { setClock } from '../data/app';

import { newCoachPhone, putAway, wordsIn, type CoachPhone, type Quick } from './coach-phone';

/**
 * Something hurts, Sick and I'm back run on the phone. Here nobody has agreed to the coach, nobody has paid, and there is no
 * signal. What they do to the sessions is held by something-hurts.test.ts and back.test.ts.
 *
 * Travelling and Short on time are paid (DECISIONS, card 5), so they are not here.
 */
let phone: CoachPhone;
beforeEach(async () => {
  phone = await newCoachPhone();
  phone.network.offline = true;
});
afterEach(putAway);

const TODAY = '2026-12-30';
const noon = (day: string) => setClock(`${day}T12:00:00.000Z`);
const DOCTOR = 'Pain that lasts or gets worse: see a doctor or physio.';

const opens = (change: Quick) => phone.in((chat) => chat.quick(change));
const sets = async (change: Quick) => {
  const id = await opens(change);
  await phone.in((chat) => chat.hold(id));
  return id;
};
const cardWords = (id: string) => wordsIn(phone.sees.messages.find((m) => m.card?.id === id)!);
const covers = (s: z.infer<typeof Situation>, day: string, until = s.until) => s.from <= day && (until === null || day <= until);
/** The parts that are out of the plan on this day. Pain with no end counts for 7 days, as in src/domain/coach/situations.ts. */
const hurting = (day: string) =>
  phone
    .holds('situation')
    .filter((s) => s.kind === 'hurting' && covers(s, day, s.until ?? addDays(s.from, 6)))
    .flatMap((s) => s.detail);
const paused = (day: string) => phone.holds('situation').some((s) => s.kind === 'sick' && covers(s, day));

describe('for somebody who never paid and agreed to nothing', () => {
  it('[COACH-003] Something hurts, Sick and I’m back are there, with no price and no plan beside them', async () => {
    await sets({ kind: 'sick' });
    const quick = phone.sees.quick.map((chip) => chip.replace('’', "'"));
    expect(quick).toEqual(expect.arrayContaining(['Something hurts', "I'm back"]));
    expect(quick.join(' ')).not.toMatch(/\bpro\b|[$€£]|free try/i);
  });

  it.each<[string, Quick]>([
    ['Something hurts', { kind: 'hurting', part: 'shoulder' }],
    ['Sick', { kind: 'sick' }],
    ['I’m back', { kind: 'back' }],
  ])('[COACH-003] %s works in full without a signal and without a model', async (_, change) => {
    if (change.kind === 'back') await sets({ kind: 'sick' });
    const id = await sets(change);
    expect(phone.card(id).done).toBe(true);
    expect(cardWords(id)).not.toMatch(/\bpro\b|[$€£]|subscribe/i);
    expect(phone.tried).toEqual([]);
    phone.network.offline = false;
    await phone.in((chat) => chat.sendWaiting());
    expect(phone.tried).toEqual([]);
  });
});

describe('Something hurts', () => {
  it('[COACH-025] a tap on its button changes nothing, and it says to hold', async () => {
    const id = await opens({ kind: 'hurting', part: 'shoulder' });
    await phone.in((chat) => chat.press(id));
    expect(phone.holds('situation')).toEqual([]);
    expect(phone.card(id)).toMatchObject({ said: 'Press and hold', done: false });
  });

  it('[COACH-003] set, the part is out for 7 days from today, and the line about a doctor is there all along', async () => {
    const id = await opens({ kind: 'hurting', part: 'shoulder' });
    expect(cardWords(id)).toContain(DOCTOR);
    await phone.in((chat) => chat.hold(id));
    expect([0, 6, 7].map((n) => hurting(addDays(TODAY, n)))).toEqual([['shoulder'], ['shoulder'], []]);
    expect(cardWords(id)).toContain(DOCTOR);
  });

  it('[COACH-010] the check on its card puts it back, and the card can be set again', async () => {
    const id = await sets({ kind: 'hurting', part: 'knee' });
    await phone.in((chat) => chat.putBack(id));
    expect(hurting(TODAY)).toEqual([]);
    await phone.in((chat) => chat.hold(id));
    expect(hurting(TODAY)).toEqual(['knee']);
  });

  it('[COACH-010] putting one back leaves the other', async () => {
    await sets({ kind: 'hurting', part: 'knee' });
    const id = await sets({ kind: 'hurting', part: 'wrist' });
    await phone.in((chat) => chat.putBack(id));
    expect(hurting(TODAY)).toEqual(['knee']);
  });
});

describe('Sick', () => {
  it('[COACH-006] changes nothing until it is held, and says what it will do', async () => {
    const id = await opens({ kind: 'sick' });
    await phone.in((chat) => chat.press(id));
    expect(phone.holds('situation')).toEqual([]);
    expect(cardWords(id)).toMatch(/training/i);
    expect(cardWords(id)).toMatch(/food/i);
  });

  it('[COACH-006] held, training is paused from today until they say they are back', async () => {
    await sets({ kind: 'sick' });
    expect([TODAY, addDays(TODAY, 40)].map(paused)).toEqual([true, true]);
    await phone.open();
    expect(paused(TODAY)).toBe(true);
  });

  it('[COACH-006] I’m back ends the pause on the day it is said, and keeps when it began', async () => {
    await sets({ kind: 'sick' });
    noon('2027-01-03');
    await sets({ kind: 'back' });
    expect(['2026-12-30', '2027-01-02', '2027-01-03'].map(paused)).toEqual([true, true, false]);
  });

  it('[COACH-010] I’m back by mistake can be put back: the pause goes on as it was', async () => {
    await sets({ kind: 'sick' });
    const before = phone.plan;
    noon('2027-01-03');
    const id = await sets({ kind: 'back' });
    await phone.in((chat) => chat.putBack(id));
    expect(phone.plan).toEqual(before);
  });
});

/** Something hurt on December 23. Its seventh and last day is December 29. */
describe('does it still hurt', () => {
  const FIRST = '2026-12-23';
  const hurt = (id: string, part: 'shoulder' | 'knee', day = FIRST) =>
    ['situation', id, somethingHurts({ id, part, day }).situation] as const;
  const asked = () => phone.chat.hurtingToAsk();
  const answers = (yes: boolean) => phone.in((chat) => chat.stillHurts(yes));

  it('[COACH-005] is not asked while the 7 days last, nor when nothing ever hurt', async () => {
    expect(asked()).toEqual([]);
    noon('2026-12-29');
    await phone.had(hurt('s1', 'shoulder'));
    expect(asked()).toEqual([]);
  });

  it('[COACH-005] is asked on the eighth day, and by looking nothing changes', async () => {
    await phone.had(hurt('s1', 'shoulder'));
    const before = phone.plan;
    expect(asked()).toEqual(['shoulder']);
    expect(phone.plan).toEqual(before);
    expect(phone.tried).toEqual([]);
  });

  it('[COACH-005] No brings the lifts back, and it is not asked again', async () => {
    await phone.had(hurt('s1', 'shoulder'));
    await answers(false);
    expect(hurting(TODAY)).toEqual([]);
    for (const day of [TODAY, '2026-12-31', '2027-01-06', '2027-03-01']) {
      noon(day);
      await phone.open();
      expect(asked()).toEqual([]);
    }
  });

  it('[COACH-005] Yes keeps them out 7 more days, and only then it is asked again', async () => {
    await phone.had(hurt('s1', 'shoulder'));
    await answers(true);
    expect([0, 6, 7].map((n) => hurting(addDays(TODAY, n)))).toEqual([['shoulder'], ['shoulder'], []]);
    noon('2027-01-05');
    await phone.open();
    expect(asked()).toEqual([]);
    noon('2027-01-06');
    await phone.open();
    expect(asked()).toEqual(['shoulder']);
  });

  it('[COACH-005] opened only weeks later, it is asked then, and 7 days count from that day', async () => {
    noon('2027-01-20');
    await phone.had(hurt('s1', 'shoulder'));
    expect(asked()).toEqual(['shoulder']);
    await answers(true);
    expect(['2027-01-20', '2027-01-26', '2027-01-27'].map(hurting)).toEqual([['shoulder'], ['shoulder'], []]);
  });

  it('[COACH-005] a part whose days are not over is left alone by the answer', async () => {
    await phone.had(hurt('s1', 'shoulder'), hurt('s2', 'knee', '2026-12-28'));
    expect(asked()).toEqual(['shoulder']);
    await answers(false);
    expect(hurting(TODAY)).toEqual(['knee']);
  });

  it('[COACH-005] what was put back is never asked about', async () => {
    const id = await sets({ kind: 'hurting', part: 'shoulder' });
    await phone.in((chat) => chat.putBack(id));
    noon('2027-01-06');
    await phone.open();
    expect(asked()).toEqual([]);
  });
});
