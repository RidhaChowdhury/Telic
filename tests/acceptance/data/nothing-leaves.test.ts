import { CONSENTS, type ConsentKind } from '@/contracts/consent';
import { KINDS } from '@/contracts/records';
import { coachMayRead, sentToTelic } from '@/state/consent';
import { EMPTY_LOG, waterOn } from '@/state/logStore';

import { BACKUP, DAY, DAY_ACTIONS, PLAN_ACTIONS, aDay } from './a-day';
import { newPhone, type Phone } from './app';
import { emptyD1 } from './d1';
import { askTheCoach, findFood, listenTo, type Heard } from './listen';
import { stopTheClock } from './server';
import { answer, flip } from './switches';

/**
 * DATA-001 by listening: a whole phone is used for a day, with the app's own sync, coach question and food search, and
 * every request it makes is read. The photo of a meal has no call in the app yet: FOOD-045 (S7-03) listens to that one.
 */
const RELEASE_1 = (Object.keys(CONSENTS) as ConsentKind[]).filter((k) => CONSENTS[k].release === 'R1');
const QUESTION = 'My left knee hurts, what now?';

/** Words that are in the day, by the yes each of them needs. Kinds that are one record have no word of their own here. */
const WORDS = {
  training: ['legs-1', 'Back squat', '102.5', 'Landmine press', 'Pushing day', 'Spring plan', 'let-go', '"compound":205'],
  food: ['Overnight oats', 'oats-1', 'drink-1', 'drink-2', '473.176'],
  recovery: [`check:${DAY}`, '"feel":4'],
  body: ['81.4', '"goal":"gain"'],
} as const;
const EVERY_WORD = [...Object.values(WORDS).flat(), QUESTION];
const wordsIn = (heard: readonly Heard[], words: readonly string[] = EVERY_WORD) =>
  words.filter((w) => heard.some((r) => r.text.includes(w)));

let phone: Phone;
let heard: Heard[];

beforeEach(async () => {
  stopTheClock();
  phone = await newPhone(emptyD1());
});
afterEach(() => {
  jest.useRealTimers();
});

/** Logs one thing after the other, with a sync after each, then asks the coach and looks for a food. */
async function useForADay() {
  heard = listenTo(phone);
  for (const action of [...DAY_ACTIONS, ...PLAN_ACTIONS]) {
    await phone.does(action);
    await phone.sync();
  }
  await askTheCoach(phone, QUESTION);
  return findFood(phone, 'banana', '0000000000017');
}

describe.each([
  ['on a new install', false],
  ['signed in with Apple', true],
])('%s', (_, signedIn) => {
  beforeEach(async () => {
    if (signedIn) await phone.signIn('000000.test');
  });

  it('[DATA-001] after a no to everything, a day of use sends nothing that was logged', async () => {
    await flip(phone, RELEASE_1, false, '07:00');
    await useForADay();
    expect(wordsIn(heard)).toEqual([]);
  });

  it('[DATA-001] when nothing was ever asked, a day of use sends nothing that was logged', async () => {
    await useForADay();
    expect(wordsIn(heard)).toEqual([]);
  });

  it('[DATA-001] a yes that was taken back before the first sync sends nothing', async () => {
    await flip(phone, [...BACKUP, 'coach'], true, '07:00');
    await flip(phone, [...BACKUP, 'coach'], false, '07:30');
    await useForADay();
    expect(wordsIn(heard)).toEqual([]);
  });
});

it('[DATA-001] after a no to everything, logging and finding food still work, also when the app opens again', async () => {
  await flip(phone, RELEASE_1, false, '07:00');
  const { found, scanned } = await useForADay();
  await phone.open();
  expect([found.map((f) => f.name), scanned?.name]).toEqual([['Banana'], 'Banana']);
  expect(waterOn(phone.log, DAY)).toBeCloseTo(723.176, 3);
  expect(phone.log.food.map((f) => f.id)).toEqual(['oats-1']);
  expect(phone.log.sessions.map((s) => s.id)).toEqual(['legs-1']);
  expect(phone.log.checks.map((c) => c.feel)).toEqual([4]);
  expect(phone.log.routines.map((r) => r.name)).toEqual(['Pushing day']);
});

describe('one yes', () => {
  beforeEach(async () => {
    await phone.signIn('000000.test');
  });

  it.each(BACKUP)('[DATA-001] to %s sends that kind and no other', async (kind) => {
    await flip(phone, [kind], true, '07:00');
    await useForADay();
    expect(wordsIn(heard)).toEqual([...WORDS[kind]]);
  });

  it('[DATA-001] to the coach sends the question and nothing that was logged', async () => {
    await flip(phone, ['coach'], true, '07:00');
    await useForADay();
    expect(wordsIn(heard)).toEqual([QUESTION]);
  });
});

describe('the switches and the coach', () => {
  it('[DATA-001] on a new install every switch under Sent to Telic is off', () => {
    expect(sentToTelic(EMPTY_LOG).filter((row) => row.on)).toEqual([]);
  });

  it('[DATA-001] after a no to everything they are all still off', () => {
    expect(sentToTelic(answer(EMPTY_LOG, RELEASE_1, false, '07:00')).filter((row) => row.on)).toEqual([]);
  });

  it.each(KINDS)('[DATA-001] after a no to everything the coach may not be given a %s record', (kind) => {
    expect(coachMayRead(answer(aDay(), RELEASE_1, false, '12:00'), kind)).toBe(false);
  });
});
