import { SETTINGS } from '@/contracts/settings';
import { addDays } from '@/domain/dates';

import { after, aPerson, buildCheckIn, MONDAY, night, ofKind, slept, type Person } from './person';

const offers = (person: Person) => ofKind(buildCheckIn(person), 'bedtime');
/** The bedtime of the settings once it was set, in minutes after midnight of the evening. Half past midnight is 1470. */
const bedtime = (person: Person) => after(person, offers(person)).settings['sleep.bed.at'];
const clock = (hours: number, minutes: number) => hours * 60 + minutes;

describe('a week of short nights', () => {
  it('[WEEK-005] the target is 8 hours until somebody changes it', () => {
    expect(SETTINGS['sleep.target'].default).toBe(480);
  });

  it.each([
    [450, 1],
    [451, 0],
    [480, 0],
    [540, 0],
  ])('[WEEK-005] %i minutes a night against 8 hours: %i bedtime offered', (asleepMin, count) => {
    expect(offers(aPerson({ nights: slept(asleepMin) }))).toHaveLength(count);
  });

  it('[WEEK-005] it is the average of the nights that counts, not each night', () => {
    const nights = slept(480).map((n, i) => (i < 4 ? night(n.day, 415) : n));
    // Of the last 7 nights 4 had 415 minutes and 3 had 480: 443 on average.
    expect(offers(aPerson({ nights }))).toHaveLength(1);
  });

  it('[WEEK-005] only the last 7 nights count', () => {
    expect(offers(aPerson({ nights: slept(480, { earlier: 300 }) }))).toEqual([]);
  });

  it.each([
    // Up at 6:40, less 8 hours, less 15 minutes is 22:25.
    ['6:40', '06:40', 480, 450, clock(22, 30)],
    ['7:00', '07:00', 480, 420, clock(22, 45)],
    // 21:25 for 9 hours.
    ['6:40, with a target of 9 hours', '06:40', 540, 480, clock(21, 30)],
    // 0:45, which is still the same evening.
    ['9:00', '09:00', 480, 420, clock(24, 45)],
  ])('[WEEK-005] up at %s', (_, woke, target, asleepMin, bed) => {
    expect(bedtime(aPerson({ nights: slept(asleepMin, { woke }), settings: { 'sleep.target': target } }))).toBe(bed);
  });

  it('[WEEK-005] the usual wake time is not moved by one morning in bed until 11', () => {
    const nights = slept(420).map((n) => (n.day === addDays(MONDAY, -1) ? night(n.day, 420, '11:00') : n));
    expect(bedtime(aPerson({ nights }))).toBe(clock(22, 30));
  });

  it('[WEEK-005] once set, the bedtime is on, and it can be read before', () => {
    const person = aPerson({ nights: slept(450) });
    const [offer] = offers(person);
    expect(after(person, [offer!]).settings['sleep.bed.on']).toBe(true);
    expect(offer!.to).toMatch(/\b(10:30|22:30)\b/);
  });

  it('[WEEK-005] somebody who already has this bedtime is not offered it again', () => {
    const settings = { 'sleep.bed.on': true, 'sleep.bed.at': clock(22, 30) };
    expect(offers(aPerson({ nights: slept(450), settings }))).toEqual([]);
  });

  it('[WEEK-005] up at 4, it offers a time that the settings can hold, or none', () => {
    // 19:45, and the earliest bedtime is 20:00. `after` refuses a setting that the contract refuses.
    const at = bedtime(aPerson({ nights: slept(420, { woke: '04:00' }) }));
    expect([undefined, clock(20, 0)]).toContain(at);
  });

  it.each([
    ['no nights', []],
    ['one night', [night(MONDAY, 300)]],
    ['no night in the last 7', [8, 9, 10, 11, 12, 13].map((n) => night(addDays(MONDAY, -n), 300))],
  ])('[WEEK-005] with %s there is no average, and no bedtime', (_, nights) => {
    expect(offers(aPerson({ nights }))).toEqual([]);
  });
});
