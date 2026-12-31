/** @jest-environment ./tests/acceptance/food/houston-time.js */
import { loggedAt } from '@/domain/food';

/**
 * The time wheel in the food panel. loggedAt(day, clock, now) is the instant that is saved, as the contract's IsoTime.
 * The phone is in Houston: 6 hours behind UTC in winter, 5 in summer.
 */
const NOW = new Date('2026-12-30T21:10:00.000Z'); // Wednesday, 15:10
const TODAY = '2026-12-30';

const two = (n: number) => String(n).padStart(2, '0');
const onTheWall = (iso: string) => `${two(new Date(iso).getHours())}:${two(new Date(iso).getMinutes())}`;
/** Every stop of the wheel, 5 minutes apart. */
const STOPS = Array.from({ length: 288 }, (_, i) => `${two(Math.floor(i / 12))}:${two((i % 12) * 5)}`);

describe('a time that has not come yet', () => {
  it.each(['18:00', '15:15', '15:11', '23:55'])('[FOOD-008] %s, picked at 15:10, returns to now', (clock) => {
    expect(loggedAt(TODAY, clock, NOW)).toBe(NOW.toISOString());
  });

  it('[FOOD-008] a day that has not come yet returns to now', () => {
    expect(loggedAt('2026-12-31', '08:00', NOW)).toBe(NOW.toISOString());
  });

  it('[FOOD-008] just after midnight, 23:50 today returns to now', () => {
    const now = new Date('2026-12-31T06:05:00.000Z'); // Thursday, 00:05
    expect(loggedAt('2026-12-31', '23:50', now)).toBe(now.toISOString());
  });
});

describe('a time that has passed', () => {
  it.each([
    ['12:10', '2026-12-30T18:10:00.000Z'],
    ['15:05', '2026-12-30T21:05:00.000Z'],
    ['15:10', '2026-12-30T21:10:00.000Z'],
    ['00:00', '2026-12-30T06:00:00.000Z'],
  ])('[FOOD-008] %s, picked at 15:10, is kept', (clock, at) => {
    expect(loggedAt(TODAY, clock, NOW)).toBe(at);
  });

  it('[FOOD-008] 18:00 yesterday is kept', () => {
    expect(loggedAt('2026-12-29', '18:00', NOW)).toBe('2026-12-30T00:00:00.000Z');
  });

  it('[FOOD-008] just after midnight, 23:50 yesterday is kept', () => {
    expect(loggedAt('2026-12-30', '23:50', new Date('2026-12-31T06:05:00.000Z'))).toBe('2026-12-31T05:50:00.000Z');
  });
});

describe('the days the clocks change', () => {
  it('[FOOD-008] in March, times before and after the change are kept, and a later one returns to now', () => {
    const now = new Date('2027-03-14T20:10:00.000Z'); // 15:10, in summer time since 02:00
    expect(loggedAt('2027-03-14', '01:30', now)).toBe('2027-03-14T07:30:00.000Z');
    expect(loggedAt('2027-03-14', '08:00', now)).toBe('2027-03-14T13:00:00.000Z');
    expect(loggedAt('2027-03-14', '18:00', now)).toBe(now.toISOString());
  });

  it('[FOOD-008] in November, times before and after the change are kept, and a later one returns to now', () => {
    const now = new Date('2027-11-07T21:10:00.000Z'); // 15:10, in winter time since 02:00
    expect(loggedAt('2027-11-07', '00:30', now)).toBe('2027-11-07T05:30:00.000Z');
    expect(loggedAt('2027-11-07', '08:00', now)).toBe('2027-11-07T14:00:00.000Z');
    expect(loggedAt('2027-11-07', '18:00', now)).toBe(now.toISOString());
  });

  it.each([
    ['2027-03-14', '2027-03-14T08:05:00.000Z', 'just after 02:00 became 03:00'],
    ['2027-11-07', '2027-11-07T06:20:00.000Z', '01:20, the first time'],
    ['2027-11-07', '2027-11-07T07:20:00.000Z', '01:20, the second time'],
  ])('[FOOD-008] on %s no stop of the wheel is ahead of %s, %s', (day, iso) => {
    const now = new Date(iso);
    const ahead = STOPS.filter((clock) => new Date(loggedAt(day, clock, now)).getTime() > now.getTime());
    expect(ahead).toEqual([]);
  });

  it('[FOOD-008] an ordinary day reads back every time that was picked', () => {
    const past = STOPS.filter((clock) => clock <= '15:10');
    expect(past.map((clock) => onTheWall(loggedAt(TODAY, clock, NOW)))).toEqual(past);
  });
});
