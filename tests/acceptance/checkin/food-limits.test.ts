import { energyOf } from '@/domain/goal';
import { addDays } from '@/domain/dates';
import type { Profile } from '@/domain/log';
import { bodyOn } from '@/domain/nutrition';
import { limitFoodTarget } from '@/domain/safety';

import { dice } from '../goal/people';

import {
  after,
  aPerson,
  buildCheckIn,
  cut,
  eats,
  gain,
  hold,
  MONDAY,
  morning,
  ofKind,
  onALine,
  PREGNANT,
  SAM,
  texts,
  tooSlow,
  type Person,
} from './person';

const foodOffers = (person: Person) => ofKind(buildCheckIn(person), 'food');
const nextKcal = (person: Person) => after(person, foodOffers(person)).target!.kcal;
/** The least this person may be told to eat, from the finished rules of S5-03. */
const least = (profile: Profile, day = MONDAY) => limitFoodTarget(bodyOn(profile, 0, morning(day))!, 0).kcal!;
/** The target of somebody who loses too slowly, week after week, until the check-in leaves food alone. */
function settle(profile: Profile, from: number): number {
  let kcal = from;
  for (let week = 0; week < 20; week++) {
    const today = addDays(MONDAY, week * 7);
    const next = nextKcal(tooSlow({ profile, target: eats(kcal, { from: addDays(today, -21) }) }, today));
    if (next === kcal) return kcal;
    expect(kcal - next).toBeLessThanOrEqual(100);
    kcal = next;
  }
  throw new Error('Food kept going down');
}

describe('never past the floor or the weekly limit', () => {
  /** Mostly sitting: 1% a week would allow 1,389 kcal, and his body at rest uses 1,830. */
  const SITTING: Profile = { ...SAM, activity: 'low' };

  it('[WEEK-001] the two people of these tests are stopped by two different limits', () => {
    expect([least(SAM), least(SITTING)]).toEqual([1938, 1830]);
  });

  it.each([
    ['the weekly limit', SAM, 1938],
    ['the floor', SITTING, 1830],
  ])('[WEEK-001] at %s, food does not go down, and it says no change', (_, profile, kcal) => {
    const person = tooSlow({ profile, target: eats(kcal) });
    expect(foodOffers(person)).toEqual([]);
    expect(buildCheckIn(person).food).toMatch(/no change/i);
  });

  it.each([
    ['the weekly limit', SAM, 1938],
    ['the floor', SITTING, 1830],
  ])('[WEEK-001] 40 kcal above %s, food never goes further down than that', (_, profile, kcal) => {
    const next = nextKcal(tooSlow({ profile, target: eats(kcal + 40) }));
    expect(next).toBeGreaterThanOrEqual(kcal);
    expect(next).toBeLessThanOrEqual(kcal + 40);
  });

  it('[WEEK-001] a target that is under the least by now goes up to it at once, as a safety change', () => {
    const person = aPerson({ target: eats(1700) });
    expect(foodOffers(person).map((c) => c.safety)).toEqual([true]);
    expect(nextKcal(person)).toBeGreaterThanOrEqual(1938);
  });

  it('[WEEK-001] losing more than 1% a week is answered with more food, as a safety change', () => {
    const person = aPerson({ measures: onALine(-1.2) });
    expect(foodOffers(person).map((c) => c.safety)).toEqual([true]);
    expect(nextKcal(person)).toBeGreaterThanOrEqual(2500);
  });

  it('[WEEK-001] somebody under 18 gets no food target from it', () => {
    expect(foodOffers(tooSlow({ profile: { ...SAM, birthYear: 2011, noLossTargets: true } }))).toEqual([]);
  });

  it('[WEEK-001] nobody of 1,500 invented people is told to eat less than their least', () => {
    const { between, pick } = dice(65);
    for (let n = 0; n < 1500; n++) {
      const heightCm = Math.round(between(145, 205));
      const weightKg = Math.round(between(17, 45) * (heightCm / 100) ** 2 * 10) / 10;
      const profile: Profile = {
        ...SAM,
        sex: pick(['male', 'female']),
        birthYear: Math.round(between(1945, 2007)),
        heightCm,
        weightKg,
        activity: pick(['low', 'moderate', 'high']),
        noLossTargets: between(0, 1) < 0.1,
      };
      const person = aPerson({
        profile,
        goal: pick([cut({ landKg: { low: weightKg * 0.85, high: weightKg * 0.88 } }), hold, gain]),
        target: eats(Math.round(between(1500, 4000)), { basis: { sex: profile.sex, restingKcal: 1000 } }),
        measures: onALine(between(-1.5, 1.5), { kg: weightKg }),
      });
      const offers = foodOffers(person);
      if (offers.length) expect({ n, ok: nextKcal(person) >= least(profile) }).toEqual({ n, ok: true });
    }
  });
});

/**
 * Resting energy times 1.3, 1.45 or 1.6 is what the body burns in a day. Somebody who may not lose is never told to eat less
 * than that, so the least the check-in goes to shows which step it took.
 */
describe('what the body burns, by the step picked in Settings', () => {
  // At rest she uses 1,414 kcal: 10 times 68 kg, 6.25 times 168 cm, less 5 times 31 years, less 161.
  it.each([
    ['mostly sitting', 'low', 1838],
    ['some walking', 'moderate', 2050],
    ['an active job', 'high', 2262],
  ] as const)('[SET-019] with %s, a target that is too low goes up to %s: %i kcal', (_, activity, burns) => {
    const profile: Profile = { ...PREGNANT, activity };
    const kcal = nextKcal(aPerson({ profile, goal: hold, measures: onALine(0, { kg: 68 }), target: eats(1500) }));
    expect(kcal).toBeGreaterThanOrEqual(burns);
    expect(kcal).toBeLessThan(burns + 50);
  });

  it('[SET-019] week after week of losing too slowly ends at the least for an active job, and not one step lower', () => {
    const kcal = settle(SAM, 2800);
    expect(kcal).toBeGreaterThanOrEqual(1938);
    expect(kcal).toBeLessThan(2038);
  });

  it('[SET-019] the check-in, goal setup and Settings have the same burn', () => {
    const { weightKg, heightCm, sex } = SAM;
    for (const activity of ['low', 'moderate', 'high'] as const) {
      const goalSetup = energyOf({ sex, heightCm, weightKg, ageYears: 40, activity })!.burnKcal;
      const settings = bodyOn({ ...SAM, activity }, 0, morning(MONDAY))!.burnKcal;
      const profile = { ...SAM, activity, noLossTargets: true };
      const checkIn = nextKcal(aPerson({ profile, goal: hold, measures: onALine(0), target: eats(1500) }));
      expect(goalSetup).toBeCloseTo(settings, 6);
      expect(checkIn).toBeGreaterThanOrEqual(goalSetup);
      expect(checkIn).toBeLessThan(goalSetup + 50);
    }
  });
});

describe('pregnant or breastfeeding', () => {
  const she = (over: Partial<Person> = {}) =>
    aPerson({ profile: PREGNANT, goal: hold, target: eats(2100), measures: onALine(0, { kg: 68 }), ...over });
  /** Some walking, 1,414 kcal at rest. */
  const BURNS = 2050;

  it.each([-0.4, 0, 0.2, 0.4, 0.6])('[SAFE-002] at %f kg a week, food never goes under what she burns', (perWeek) => {
    expect(nextKcal(she({ measures: onALine(perWeek, { kg: 68 }) }))).toBeGreaterThanOrEqual(BURNS);
  });

  it('[SAFE-002] a goal to lose that is still there does not take food down', () => {
    const goal = cut({ landKg: { low: 60, high: 62 }, startWeightKg: 70 });
    expect(nextKcal(she({ goal, measures: onALine(0.2, { kg: 68 }) }))).toBeGreaterThanOrEqual(BURNS);
  });

  it('[SAFE-002] a target that is still a loss is taken back up, as a safety change', () => {
    const person = she({ goal: cut({ landKg: { low: 60, high: 62 } }), target: eats(1650), measures: onALine(-0.3, { kg: 68 }) });
    expect(foodOffers(person).map((c) => c.safety)).toEqual([true]);
    expect(nextKcal(person)).toBeGreaterThanOrEqual(BURNS);
  });

  it('[SAFE-002] it says nothing about a loss to come', () => {
    const goal = cut({ landKg: { low: 60, high: 62 }, startWeightKg: 70 });
    for (const over of [{}, { goal }, { goal, target: eats(1650) }]) {
      expect(texts(buildCheckIn(she(over))).join('\n')).not.toMatch(/\b(lose|losing|cut|deficit|too slow(ly)?|behind)\b/i);
    }
  });

  it('[SAFE-002] the same holds for somebody who has nothing to lose', () => {
    // 175 cm and 55 kg is a body mass index of 18.
    const profile: Profile = { ...SAM, heightCm: 175, weightKg: 55, activity: 'moderate' };
    const person = aPerson({ profile, goal: hold, measures: onALine(0.4, { kg: 55 }), target: eats(2200) });
    expect(nextKcal(person)).toBeGreaterThanOrEqual(least(profile));
  });
});
