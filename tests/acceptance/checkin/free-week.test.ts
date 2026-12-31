import { addDays } from '@/domain/dates';

import {
  after,
  buildCheckIn,
  cut,
  eats,
  hold,
  MONDAY,
  morning,
  onALine,
  openCheckIn,
  PREGNANT,
  setCheckIn,
  slept,
  threeChanges,
  topped,
  type Person,
} from './person';

/**
 * WEEK-010: the first check-in is free, the ones after it are in the plan, and what keeps somebody safe never is. That the
 * sheet comes up on the phone is in the flow check-in-second.
 */
const NEXT = addDays(MONDAY, 7);
const NOBODY_PAYS = { hasPlan: false };
const everything = (p: Person) => {
  const checkIn = buildCheckIn(p);
  const ids = checkIn.changes.map((c) => c.change.id);
  return { offers: checkIn.changes, changes: setCheckIn(checkIn, ids, morning(MONDAY)) };
};
/** The second Monday of somebody who set all three changes a week ago, and for whom there are three new ones now. */
function secondMonday(over: Partial<Person> = {}): Person {
  const first = threeChanges();
  const { offers, changes } = everything(first);
  const { target } = after(first, offers);
  return threeChanges({ target, changes, checkIns: [MONDAY], settings: { 'sleep.target': 540 }, ...over }, NEXT);
}

describe('the first check-in', () => {
  it('[WEEK-010] is open without a plan, with everything in it', () => {
    const person = threeChanges();
    expect(openCheckIn(person, NOBODY_PAYS)).toMatchObject({ needsPlan: false, checkIn: buildCheckIn(person) });
  });

  it('[WEEK-010] is still open later that day and later that week, once it was opened', () => {
    for (const day of [MONDAY, addDays(MONDAY, 1), addDays(MONDAY, 6)]) {
      expect(openCheckIn(threeChanges({ checkIns: [MONDAY] }, day), NOBODY_PAYS).needsPlan).toBe(false);
    }
  });

  it('[WEEK-010] is free also three weeks after somebody began', () => {
    expect(openCheckIn(threeChanges({}, addDays(MONDAY, 21)), NOBODY_PAYS).needsPlan).toBe(false);
  });
});

describe('the second one, without a plan', () => {
  it('[WEEK-010] asks for the plan', () => {
    expect(openCheckIn(secondMonday(), NOBODY_PAYS).needsPlan).toBe(true);
  });

  it('[WEEK-010] asks for it as well when the first one was a month ago', () => {
    const person = threeChanges({ checkIns: [MONDAY] }, addDays(MONDAY, 35));
    expect(openCheckIn(person, NOBODY_PAYS).needsPlan).toBe(true);
  });

  it('[WEEK-010] still shows the free week, with the calories before and after it', () => {
    const { freeWeek } = openCheckIn(secondMonday(), NOBODY_PAYS);
    const food = freeWeek.find((c) => c.from.includes('2,400'));
    expect(food).toMatchObject({ from: expect.stringContaining('2,400'), to: expect.stringContaining('2,300') });
    expect(freeWeek).toHaveLength(3);
  });

  it('[WEEK-010] shows nothing as changed in the free week that was not set then', () => {
    const changes = setCheckIn(buildCheckIn(threeChanges()), [], morning(MONDAY));
    const { freeWeek } = openCheckIn(secondMonday({ changes, target: eats(2400) }), NOBODY_PAYS);
    expect(freeWeek.map((c) => c.to).join('\n')).not.toContain('2,300');
  });

  it('[WEEK-010] has nothing to set when nothing is unsafe', () => {
    const { checkIn } = openCheckIn(secondMonday(), NOBODY_PAYS);
    expect(checkIn.changes).toEqual([]);
    expect(setCheckIn(checkIn, [], morning(NEXT))).toEqual([]);
  });

  it('[WEEK-010] changes nothing in what it was given', () => {
    const person = secondMonday();
    const given = JSON.stringify(person);
    openCheckIn(person, NOBODY_PAYS);
    expect(JSON.stringify(person)).toBe(given);
  });
});

describe('a safety change in the second one, without a plan', () => {
  const HER_GOAL = cut({ landKg: { low: 60, high: 62 }, startWeightKg: 70 });
  it.each([
    ['a target under the least he may eat', 1938, { target: eats(1700) }],
    ['losing more than 1% a week', 2500, { target: eats(2400), measures: onALine(-1.2, { today: NEXT }) }],
    [
      'a loss target while pregnant',
      2050,
      { profile: PREGNANT, goal: HER_GOAL, target: eats(1650), measures: onALine(0, { kg: 68, today: NEXT }) },
    ],
    [
      'a target under what she burns while breastfeeding, with no goal to lose',
      2050,
      { profile: PREGNANT, goal: hold, target: eats(1800), measures: onALine(0, { kg: 68, today: NEXT }) },
    ],
  ] as const)('[WEEK-010] %s: food goes up for free, and only that is offered', (_, least, over) => {
    // What was declined or set a week ago does not hold a safety change back.
    const person = secondMonday(over);
    const { checkIn } = openCheckIn(person, NOBODY_PAYS);
    expect(checkIn.changes.map((c) => [c.kind, c.safety])).toEqual([['food', true]]);

    const ids = checkIn.changes.map((c) => c.change.id);
    expect(setCheckIn(checkIn, ids, morning(NEXT)).map((c) => c.status)).toEqual(['applied']);
    expect(after(person, checkIn.changes).target!.kcal).toBeGreaterThanOrEqual(least);
  });
});

describe('with a plan', () => {
  it('[WEEK-010] the second one is open, with everything in it', () => {
    const person = secondMonday({ nights: slept(450, { today: NEXT }), sessions: topped(['bench-press'], NEXT) });
    const { needsPlan, checkIn } = openCheckIn(person, { hasPlan: true });
    expect(needsPlan).toBe(false);
    expect(checkIn).toEqual(buildCheckIn(person));
    expect(checkIn.changes.length).toBeGreaterThan(0);
  });
});
