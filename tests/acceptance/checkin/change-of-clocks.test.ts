/** @jest-environment ./tests/acceptance/coach/houston-time.js */
import { addDays } from '@/domain/dates';

import {
  after,
  aPerson,
  at,
  buildCheckIn,
  cut,
  eaten,
  eats,
  MONDAY,
  ofKind,
  onALine,
  SAMS_PACE,
  slept,
  slowerBy,
  threeChanges,
  tooSlow,
  weekOf,
  weighed,
  type Person,
} from './person';

/** A phone in Houston, 5 or 6 hours behind UTC. The clocks changed on March 14 and on November 7, both a Sunday. */
const SPRING = '2027-03-15';
const AUTUMN = '2027-11-08';
/** The goal and the target of Sam, moved to that Monday. */
const on = (today: string): Partial<Person> => ({
  goal: cut({ startedOn: addDays(today, -70) }),
  target: eats(2400, { from: addDays(today, -28) }),
});
const food = (person: Person) => after(person, ofKind(buildCheckIn(person), 'food')).target;

describe.each([
  ['spring', SPRING],
  ['autumn', AUTUMN],
])('the Monday after the change of clocks in %s', (_, today) => {
  it('[WEEK-001] is a Monday in Houston, the day after the change', () => {
    expect(at(today, '12:00').getDay()).toBe(1);
    const hours = (day: string) => at(day, '12:00').getTimezoneOffset();
    expect(hours(today)).not.toBe(hours(addDays(today, -2)));
  });

  it('[WEEK-001] food moves by the same 100 kcal, from today', () => {
    expect(food(tooSlow(on(today), today))).toMatchObject({ kcal: 2300, from: today });
  });

  it('[WEEK-001] nobody who is on the goal is moved by the hour', () => {
    for (const perWeek of [SAMS_PACE, slowerBy(0.1), slowerBy(-0.1)]) {
      expect(ofKind(buildCheckIn(aPerson({ ...on(today), measures: onALine(perWeek, { today }) }, today)), 'food')).toEqual([]);
    }
  });

  it('[WEEK-001] 5 logged days are 5, also when one of them was 23 or 25 hours long', () => {
    expect(food(tooSlow({ ...on(today), days: eaten({ today, logged: (ago) => ago <= 5 }) }, today))!.kcal).toBe(2300);
    expect(food(tooSlow({ ...on(today), days: eaten({ today, logged: (ago) => ago <= 4 }) }, today))!.kcal).toBe(2400);
  });

  it('[WEEK-005] the bedtime follows the clock on the wall', () => {
    const person = aPerson({ ...on(today), nights: slept(450, { today }) }, today);
    expect(after(person, buildCheckIn(person).changes).settings['sleep.bed.at']).toBe(22 * 60 + 30);
  });
});

it('[WEEK-004] an easier week that has the change of clocks in it is 7 days', () => {
  const today = '2027-03-08';
  const tired = eaten({ today, band: (ago) => (ago <= 5 ? 'recover' : 'maintain') });
  const person = aPerson({ ...on(today), days: tired }, today);
  const next = weekOf(after(person, ofKind(buildCheckIn(person), 'easier_week')), today, 14);
  const easier = next.filter((s, n) => s.lifts.length && s.lifts[0]!.sets < weekOf(person, today, 14)[n]!.lifts[0]!.sets);
  expect(easier.map((s) => s.day)).toEqual([0, 2, 4].map((n) => addDays(today, n)));
});

describe('late in the evening and at night', () => {
  it('[WEEK-006] at 23:40 on Monday, when it is Tuesday in UTC, everything is from Monday', () => {
    const person = threeChanges({ now: at(MONDAY, '23:40') });
    expect(person.now.toISOString().slice(0, 10)).toBe(addDays(MONDAY, 1));
    const checkIn = buildCheckIn(person);
    expect(checkIn.day).toBe(MONDAY);
    expect(after(person, checkIn.changes).target!.from).toBe(MONDAY);
  });

  it('[WEEK-006] at 1:30 at night the day before is still going, as everywhere in Telic', () => {
    const checkIn = buildCheckIn(threeChanges({ now: at(addDays(MONDAY, 1), '01:30') }));
    expect(checkIn.day).toBe(MONDAY);
  });

  it('[WEEK-001] weigh-ins late in the evening stay on their own day', () => {
    const measures = onALine(-0.2).map((m) => weighed(m.day, m.value, '23:50'));
    expect(food(tooSlow({ measures }))!.kcal).toBe(2300);
  });
});

it('[WEEK-001] weigh-ins from a trip, with the times of another time zone, change nothing', () => {
  // The day of a weigh-in is the day the person was in. Its time is the same moment everywhere.
  const measures = onALine(SAMS_PACE).map((m, n) => (n < 10 ? { ...m, at: `${m.day}T01:10:00.000Z` } : m));
  expect(ofKind(buildCheckIn(aPerson({ measures })), 'food')).toEqual([]);
});
