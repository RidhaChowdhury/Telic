import { WaterEntry } from '@/contracts/entities/food';
import { typeAmount } from '@/domain/water';
import { EMPTY_LOG, hydrate, logReducer, pendingChanges, waterOn, type LogState } from '@/state/logStore';

/** One total for the day, that every screen reads. The flow accept/water.yml proves the screens. */
const drink = (s: LogState, id: string, day: string, at: string, ml: number) =>
  logReducer(s, { type: 'water/add', entry: { id, day, at, ml, vessel: null } });

const DAY = '2026-12-30';

describe("the day's water", () => {
  it('[WATER-001] is zero on a day with nothing logged', () => {
    expect(waterOn(EMPTY_LOG, DAY)).toBe(0);
  });

  it('[WATER-001] is the sum of the drinks of that day', () => {
    let s = drink(EMPTY_LOG, 'w1', DAY, '2026-12-30T14:00:00.000Z', 473.176);
    s = drink(s, 'w2', DAY, '2026-12-30T17:00:00.000Z', 250);
    expect(waterOn(s, DAY)).toBeCloseTo(723.176, 3);
  });

  it('[WATER-001] goes by the day on the phone, not the day in UTC', () => {
    // 11:59 PM and 12:01 AM in Houston. Both are December 31 in UTC.
    let s = drink(EMPTY_LOG, 'late', DAY, '2026-12-31T05:59:00.000Z', 300);
    s = drink(s, 'early', '2026-12-31', '2026-12-31T06:01:00.000Z', 200);
    expect(waterOn(s, DAY)).toBe(300);
    expect(waterOn(s, '2026-12-31')).toBe(200);
  });

  it('[WATER-001] is still there when the app is opened again', () => {
    const s = drink(EMPTY_LOG, 'w1', DAY, '2026-12-30T14:00:00.000Z', 500);
    expect(waterOn(hydrate(JSON.parse(JSON.stringify(s))), DAY)).toBe(500);
  });
});

describe('what is stored', () => {
  it('[WATER-004] a drink typed in ounces is stored in milliliters, in the shape the server knows', () => {
    const ml = typeAmount('16', 'oz').ml ?? NaN;
    const s = drink(EMPTY_LOG, 'w1', DAY, '2026-12-30T14:00:00.000Z', ml);
    const change = pendingChanges(s).find((c) => c.id === 'water:w1');
    expect(change?.deleted).toBe(false);
    expect(Math.abs(WaterEntry.parse(change?.body).ml - 473.176)).toBeLessThanOrEqual(0.5);
  });
});
