import type { ConsentKind } from '@/contracts/consent';
import type { FoodItem } from '@/domain/log';
import { EMPTY_LOG, hydrate, logReducer, pendingChanges, syncable, waterOn, type LogState } from '@/state/logStore';

/** DATA-002, on the phone: nothing may be sent before a yes, and a no takes nothing away. */
const DAY = '2026-12-30';
const oats: FoodItem = {
  key: 'oats',
  name: 'Oats',
  brand: null,
  servingLabel: '1 bowl',
  perServing: { kcal: 300, proteinG: 10, carbsG: null, fatG: null },
  barcode: null,
};

/** One drink, one food, a goal and a recovery check. */
const usedForADay = (): LogState => {
  let s = logReducer(EMPTY_LOG, {
    type: 'water/add',
    entry: { id: 'w1', day: DAY, at: '2026-12-30T14:00:00.000Z', ml: 473.176, vessel: null },
  });
  s = logReducer(s, {
    type: 'food/add',
    entry: { id: 'f1', day: DAY, at: '2026-12-30T14:05:00.000Z', meal: 'breakfast', item: oats, quantity: 1, source: 'search' },
  });
  s = logReducer(s, { type: 'profile', patch: { goal: 'gain' } });
  return logReducer(s, { type: 'check/put', check: { day: DAY, viewedAt: null, feel: 4, waterMl: 0 } });
};

const answer = (s: LogState, kinds: ConsentKind[], granted: boolean, at = '2026-12-30T15:00:00.000Z') =>
  logReducer(s, { type: 'consent', kinds, granted, at, wording: '2026-12-30' });

const sent = (s: LogState) =>
  syncable(s)
    .map((c) => c.id)
    .sort();

const BACKUP: ConsentKind[] = ['training', 'food', 'recovery', 'body'];

describe('what may be sent', () => {
  it('[DATA-002] nothing, when backup was never asked', () => {
    const s = usedForADay();
    expect(pendingChanges(s).length).toBeGreaterThan(0);
    expect(syncable(s)).toEqual([]);
  });

  it('[DATA-002] nothing, after a no', () => {
    expect(syncable(answer(usedForADay(), BACKUP, false))).toEqual([]);
  });

  it('[DATA-002] nothing, after a yes that was taken back', () => {
    const yes = answer(usedForADay(), BACKUP, true);
    expect(syncable(answer(yes, BACKUP, false, '2026-12-30T16:00:00.000Z'))).toEqual([]);
  });

  it('[DATA-002] nothing, from an app that backed up before anybody was asked', () => {
    const old = hydrate({ profile: { goal: 'gain' }, outbox: { profile: 1 } });
    expect(pendingChanges(old).map((c) => c.id)).toEqual(['profile']);
    expect(syncable(old)).toEqual([]);
  });

  it('[DATA-002] nothing, with a yes to what is asked separately', () => {
    expect(syncable(answer(usedForADay(), ['coach', 'food_photo', 'places'], true))).toEqual([]);
  });

  it('[DATA-002] only food and water, with a yes for food only', () => {
    expect(sent(answer(usedForADay(), ['food'], true))).toEqual(['food:f1', 'water:w1']);
  });
});

describe('the answer itself', () => {
  it('[DATA-002] is kept with its date and text version, for each kind it was about', () => {
    const s = answer(usedForADay(), ['food', 'body'], true);
    const yes = { granted: true, at: '2026-12-30T15:00:00.000Z', wording: '2026-12-30' };
    expect(s.consents).toEqual({ food: yes, body: yes });
  });

  it('[DATA-002] is still there when the app is opened again', () => {
    const s = answer(usedForADay(), ['food'], true);
    const reopened = hydrate(JSON.parse(JSON.stringify(s)));
    expect(sent(reopened)).toEqual(['food:f1', 'water:w1']);
  });
});

describe('after a no', () => {
  it('[DATA-002] everything logged stays on the phone', () => {
    const before = usedForADay();
    const after = answer(before, BACKUP, false);
    expect(waterOn(after, DAY)).toBeCloseTo(473.176, 3);
    expect(after.food).toEqual(before.food);
    expect(after.profile).toEqual(before.profile);
    expect(after.checks).toEqual(before.checks);
  });

  it('[DATA-002] water can still be logged', () => {
    const s = logReducer(answer(usedForADay(), BACKUP, false), {
      type: 'water/add',
      entry: { id: 'w2', day: DAY, at: '2026-12-30T17:00:00.000Z', ml: 250, vessel: null },
    });
    expect(waterOn(s, DAY)).toBeCloseTo(723.176, 3);
  });
});
