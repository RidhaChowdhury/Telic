import { KINDS, RECORDS } from '@/contracts/records';
import { coachMayRead, switchKind } from '@/state/consent';
import { waterOn } from '@/state/logStore';

import { aDay, at, BACKUP, DAY, DAY_ACTIONS, drink, eat } from './a-day';
import { newPhone, type Phone } from './app';
import { emptyD1, type TestD1 } from './d1';
import { stopTheClock } from './server';
import { answer, flip } from './switches';

/**
 * DATA-004. Given a phone that said yes to all four kinds at 09:00, and whose day is on the server, when Food and water
 * is switched off under Sent to Telic. The phone runs the app's own sync against the real server code.
 */
const FOOD_KINDS = KINDS.filter((k) => RECORDS[k].consent === 'food');
const isFood = (id: string) => (FOOD_KINDS as string[]).includes(id.split(':')[0] ?? '');

describe('food switched off, on a phone that backs up', () => {
  let db: TestD1;
  let phone: Phone;

  const foodOff = (clock = '12:00') => flip(phone, ['food'], false, clock);
  const onServer = (...ids: string[]) => ids.filter((id) => db.tablesHolding(id).length > 0);
  const FOOD = ['Overnight oats', 'oats-1', 'drink-1', 'drink-2'];
  const REST = ['Back squat', `check:${DAY}`, '81.4'];
  /** Ids of food and water that this phone sent from now on. */
  const listen = () => {
    const from = phone.network.sent().length;
    return () =>
      phone.network
        .sent()
        .slice(from)
        .map((c) => c.id)
        .filter(isFood);
  };

  beforeEach(async () => {
    stopTheClock();
    db = emptyD1();
    phone = await newPhone(db);
    await phone.signIn('000000.test');
    await flip(phone, BACKUP, true, '09:00');
    await phone.does(...DAY_ACTIONS);
    await phone.sync();
    if (onServer(...FOOD, ...REST).length !== FOOD.length + REST.length)
      throw new Error('The day never reached the server, so nothing here can be judged');
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('[DATA-004] what was sent of food and water is removed from the server at the next sync', async () => {
    await foodOff();
    await phone.sync();
    expect(onServer(...FOOD)).toEqual([]);
  });

  it('[DATA-004] training, recovery and weight stay there', async () => {
    await foodOff();
    await phone.sync();
    expect(onServer(...REST)).toEqual(REST);
  });

  it('[DATA-004] what is eaten and drunk later is never sent', async () => {
    const sent = listen();
    await foodOff();
    await phone.does(eat('lunch-1', '13:00'), drink('drink-3', '13:05'));
    await phone.sync();
    await phone.sync();
    expect(sent()).toEqual([]);
    expect(onServer('lunch-1', 'drink-3')).toEqual([]);
  });

  it('[DATA-004] training that is logged later is still sent', async () => {
    await foodOff();
    await phone.does({ type: 'check/put', check: { day: '2026-12-29', viewedAt: null, feel: 2, waterMl: 0 } });
    await phone.sync();
    expect(onServer('check:2026-12-29')).toEqual(['check:2026-12-29']);
  });

  it('[DATA-004] switched off without signal, nothing is sent and it is removed once there is signal', async () => {
    const sent = listen();
    phone.network.offline = true;
    await foodOff();
    await phone.does(drink('drink-3', '13:05'));
    await phone.sync().catch(() => undefined);
    await phone.open();
    phone.network.offline = false;
    await phone.sync();
    expect(sent()).toEqual([]);
    expect(onServer(...FOOD, 'drink-3')).toEqual([]);
  });

  it('[DATA-004] switched off while a sync is on its way, what was still to go stays here', async () => {
    const sent = listen();
    await phone.does(drink('drink-3', '11:00'));
    phone.network.meanwhile = ({ method, path }) => {
      if (`${method} ${path}` === 'POST /v1/entries' || !phone.log.consents.food?.granted) return;
      phone.doesAtOnce(switchKind(phone.log, 'food', false, at('12:00')));
    };
    await phone.sync();
    await phone.sync();
    expect(sent()).toEqual([]);
    expect(onServer(...FOOD, 'drink-3')).toEqual([]);
  });

  it('[DATA-004] a phone whose clock was set back two hours still has it removed', async () => {
    await foodOff('07:00');
    await phone.sync();
    expect(onServer(...FOOD)).toEqual([]);
  });

  it('[DATA-004] switched on again, all of it goes again, also what was logged in between', async () => {
    await foodOff();
    await phone.does(drink('drink-3', '13:05'));
    await phone.sync();
    await flip(phone, ['food'], true, '14:00');
    await phone.sync();
    expect(onServer(...FOOD, 'drink-3')).toEqual([...FOOD, 'drink-3']);
  });

  it('[DATA-004] everything logged is still on the phone, also after the app is opened again', async () => {
    const before = phone.log;
    await foodOff();
    await phone.sync();
    await phone.open();
    expect(phone.log.food).toEqual(before.food);
    expect(waterOn(phone.log, DAY)).toBeCloseTo(723.176, 3);
    expect(phone.log.consents.food?.granted).toBe(false);
  });

  it('[DATA-004] the other switches do not move', async () => {
    const { food: _, ...before } = phone.log.consents;
    await foodOff();
    const { food, ...others } = phone.log.consents;
    expect(food?.granted).toBe(false);
    expect(others).toEqual(before);
  });
});

/** `coachMayRead` says which kinds of record a question may hold. The coach of S6 has to ask it before each one. */
describe('food switched off, and the coach', () => {
  const backedUp = () => answer(aDay(), BACKUP, true, '09:00');
  const withCoach = () => answer(backedUp(), ['coach'], true, '09:30');
  const foodOff = () => answer(withCoach(), ['food'], false, '12:00');

  it.each(FOOD_KINDS)('[DATA-004] a question leaves out %s', (kind) => {
    expect(coachMayRead(foodOff(), kind)).toBe(false);
  });

  it.each(['session', 'planned', 'day', 'night', 'measure', 'profile'] as const)(
    '[DATA-004] a question may still use %s',
    (kind) => {
      expect(coachMayRead(foodOff(), kind)).toBe(true);
    },
  );

  it('[DATA-004] with food on, a question may use what was eaten and drunk', () => {
    expect(coachMayRead(withCoach(), 'food')).toBe(true);
    expect(coachMayRead(withCoach(), 'water')).toBe(true);
  });

  it('[DATA-004] somebody who was never asked about backup still gets answers about food', () => {
    expect(coachMayRead(answer(aDay(), ['coach'], true, '09:30'), 'food')).toBe(true);
  });
});
