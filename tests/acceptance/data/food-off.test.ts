import { KINDS, RECORDS } from '@/contracts/records';
import { coachMayRead } from '@/state/consent';
import { hydrate, logReducer, syncable, waterOn, type LogState } from '@/state/logStore';

import { answer, at, BACKUP, DAY, drink, eat, sync, aDay } from './a-day';
import { emptyD1, type TestD1 } from './d1';
import { newSignedInPhone, stopTheClock, type Phone } from './server';

/**
 * DATA-004. Given somebody who said yes to all four kinds at 09:00, and whose day is on the server, when Food and water
 * is switched off under Sent to Telic. The server here is the real server code on an empty database.
 */
const FOOD_KINDS = KINDS.filter((k) => RECORDS[k].consent === 'food');
const isFood = (id: string) => (FOOD_KINDS as string[]).includes(id.split(':')[0] ?? '');

let db: TestD1;
let phone: Phone;
let backedUp: LogState;

const foodOff = (s: LogState, clock = '12:00') => answer(s, ['food'], false, clock);
const foodOnServer = () => [...db.tablesHolding('Overnight oats'), ...db.tablesHolding('drink-1')];

beforeEach(async () => {
  stopTheClock();
  db = emptyD1();
  phone = await newSignedInPhone(db);
  backedUp = answer(aDay(), BACKUP, true, '09:00');
  await sync(phone, backedUp);
  if (!db.tablesHolding('Overnight oats').length || !db.tablesHolding('drink-1').length)
    throw new Error('The day never reached the server, so nothing here can be judged');
});
afterEach(() => {
  jest.useRealTimers();
});

describe('food switched off, on the server', () => {
  it('[DATA-004] food and water that were sent are removed at the next sync', async () => {
    await sync(phone, foodOff(backedUp));
    expect(foodOnServer()).toEqual([]);
  });

  it('[DATA-004] training, recovery and weight stay there', async () => {
    await sync(phone, foodOff(backedUp));
    expect(db.tablesHolding('Back squat')).not.toEqual([]);
    expect(db.tablesHolding(`check:${DAY}`)).not.toEqual([]);
    expect(db.tablesHolding('81.4')).not.toEqual([]);
  });

  it('[DATA-004] what is eaten and drunk later never arrives', async () => {
    const later = [eat('lunch-1', '13:00'), drink('drink-3', '13:05')].reduce(logReducer, foodOff(backedUp));
    const taken = await sync(phone, later);
    expect(taken.filter(isFood)).toEqual([]);
    expect([...db.tablesHolding('lunch-1'), ...db.tablesHolding('drink-3')]).toEqual([]);
  });

  it('[DATA-004] a phone whose clock was set back two hours still has it removed', async () => {
    await sync(phone, foodOff(backedUp, '07:00'));
    expect(foodOnServer()).toEqual([]);
  });

  it('[DATA-004] switched on again, all of it goes again, also what was logged in between', async () => {
    const off = logReducer(foodOff(backedUp), drink('drink-3', '13:05'));
    await sync(phone, off);
    await sync(phone, answer(off, ['food'], true, '14:00'));
    for (const id of ['oats-1', 'drink-1', 'drink-2', 'drink-3']) expect(db.tablesHolding(id)).not.toEqual([]);
  });
});

describe('food switched off, on the phone', () => {
  it('[DATA-004] nothing to eat or drink is sent from that moment, also before the server has heard', () => {
    const s = [eat('lunch-1', '13:00'), drink('drink-3', '13:05')].reduce(logReducer, foodOff(backedUp));
    expect(
      syncable(s)
        .map((c) => c.id)
        .filter(isFood),
    ).toEqual([]);
  });

  it('[DATA-004] everything logged is still there, also after the app is opened again', () => {
    const s = hydrate(JSON.parse(JSON.stringify(foodOff(backedUp))));
    expect(s.food).toEqual(backedUp.food);
    expect(waterOn(s, DAY)).toBeCloseTo(723.176, 3);
  });

  it('[DATA-004] the other switches do not move', () => {
    const { food, ...others } = foodOff(backedUp).consents;
    expect(food?.granted).toBe(false);
    expect(others).toEqual({
      training: backedUp.consents.training,
      recovery: backedUp.consents.recovery,
      body: backedUp.consents.body,
    });
  });
});

describe('food switched off, and the coach', () => {
  const withCoach = () => answer(backedUp, ['coach'], true, '09:30');

  it.each(FOOD_KINDS)('[DATA-004] a question leaves out %s', (kind) => {
    expect(coachMayRead(foodOff(withCoach()), kind)).toBe(false);
  });

  it.each(['session', 'planned', 'day', 'night', 'measure', 'profile'] as const)(
    '[DATA-004] a question may still use %s',
    (kind) => {
      expect(coachMayRead(foodOff(withCoach()), kind)).toBe(true);
    },
  );

  it('[DATA-004] with food on, a question may use what was eaten and drunk', () => {
    expect(coachMayRead(withCoach(), 'food')).toBe(true);
    expect(coachMayRead(withCoach(), 'water')).toBe(true);
  });

  it('[DATA-004] somebody who was never asked about backup still gets answers about food', () => {
    const s = answer(aDay(), ['coach'], true, '09:30');
    expect(coachMayRead(s, 'food')).toBe(true);
    expect(syncable(s)).toEqual([]);
  });
});

it('[DATA-004] the switch keeps the date it was tapped', () => {
  expect(foodOff(backedUp).consents.food?.at).toBe(at('12:00'));
});
