import { energyOf } from '@/domain/goal';
import { DEFAULT_PROFILE, type Profile } from '@/domain/log';
import { foodTarget } from '@/domain/nutrition';
import { dailyPlan } from '@/domain/plan';
import { limitFoodTarget } from '@/domain/safety';

import { person, SAMPLE_BODY, type Body } from './people';

/**
 * What a body uses in a day, and what follows from it:
 *
 *   energyOf(body) -> { restingKcal, burnKcal, leastKcal, proteinG }, or null while anything it needs is not known, and
 *   under 18, because no calorie target is given there
 *
 * Resting energy is Mifflin-St Jeor. Burn is resting energy times the day-to-day activity, before any training. Protein is
 * 1.8 g per kg of today's weight (docs/DECISIONS.md). The least food is the floor of `@/domain/safety`. Numbers may come out
 * exact or rounded, but the least food is never rounded down to under the floor.
 *
 * Settings and Today still work out their own numbers in `foodTarget`. The tests at the end ask that these agree with goal
 * setup: the same burn, and the same protein whatever the goal is.
 */
const nearest10 = (n: number) => Math.round(n / 10) * 10;
const body = (over: Partial<Body>): Body => ({ ...SAMPLE_BODY, ...over });

describe('the sample person', () => {
  it('[GOAL-002] rests at 1,780, burns 2,580, needs 140 g of protein and at least 1,780 kcal', () => {
    const { restingKcal, burnKcal, proteinG, leastKcal } = energyOf(SAMPLE_BODY)!;
    expect([restingKcal, burnKcal, proteinG, leastKcal].map(nearest10)).toEqual([1780, 2580, 140, 1780]);
  });
});

describe('other people', () => {
  it('[GOAL-002] a woman of 31, 168 cm and 68 kg rests at 1,414 and needs 122 g of protein', () => {
    const { restingKcal, burnKcal, proteinG } = energyOf(body({ sex: 'female', ageYears: 31, heightCm: 168, weightKg: 68 }))!;
    expect([restingKcal, burnKcal, proteinG].map(nearest10)).toEqual([1410, 2050, 120]);
  });

  it.each([
    ['a small man, 1,500 kcal', body({ ageYears: 51, heightCm: 160, weightKg: 48 }), 1500],
    ['a small woman, 1,200 kcal', body({ sex: 'female', ageYears: 60, heightCm: 152, weightKg: 47 }), 1200],
    ['a man who rests at 1,784, not 1,780', body({ ageYears: 24, heightCm: 177.6, weightKg: 78.9 }), 1784],
  ])('[GOAL-002] the least food of %s', (_, who, least) => {
    const { leastKcal } = energyOf(who)!;
    expect(leastKcal).toBeGreaterThanOrEqual(least - 1e-6);
    expect(leastKcal).toBeLessThan(least + 10);
  });

  it('[GOAL-002] the least food is a number the safety rules leave as it is', () => {
    const who = body({ ageYears: 40, heightCm: 183, weightKg: 121.3, activity: 'low' });
    const { restingKcal, burnKcal, leastKcal } = energyOf(who)!;
    const { sex, ageYears, heightCm, weightKg } = who;
    expect(limitFoodTarget(person({ sex, ageYears, heightCm, weightKg, restingKcal, burnKcal }), leastKcal)).toEqual({
      kcal: leastKcal,
      why: null,
    });
  });

  it.each(['weightKg', 'heightCm', 'ageYears', 'sex'] as const)(
    '[GOAL-002] nothing is made up while %s is not known',
    (missing) => {
      expect(energyOf(body({ [missing]: null }))).toBeNull();
    },
  );
});

describe('under 18', () => {
  it('[GOAL-008] there are no numbers at 17', () => {
    expect(energyOf(body({ ageYears: 17 }))).toBeNull();
  });

  it('[GOAL-008] at 18 there are', () => {
    expect(nearest10(energyOf(body({ ageYears: 18 }))!.restingKcal)).toBe(1800);
  });
});

const NOW = new Date('2026-06-15T12:00:00');
/** The sample person as Settings and Today know them. */
const profile = (over: Partial<Profile>): Profile => ({
  ...DEFAULT_PROFILE,
  sex: 'male',
  birthYear: 2003,
  heightCm: 177.8,
  weightKg: SAMPLE_BODY.weightKg,
  goal: 'maintain',
  activity: 'moderate',
  ...over,
});

describe('protein in Settings and on Today', () => {
  it.each([
    ['maintain', null],
    ['lose', 73.9],
    ['lose', 60],
    ['gain', 85],
  ] as const)('[GOAL-002] is what goal setup says, by today’s weight: %s, target %s kg', (goal, targetWeightKg) => {
    const shown = foodTarget(profile({ goal, targetWeightKg }), 0, NOW)!.proteinG;
    // Each number may be rounded, the one that is shown to the nearest 5.
    expect(Math.abs(shown - energyOf(SAMPLE_BODY)!.proteinG)).toBeLessThanOrEqual(3);
  });
});

/** The Monday check-in and the coach on the server do not exist yet. Their own tests ask this of them. */
describe('mostly sitting, some walking and an active job', () => {
  const LEVELS = [
    ['low', 2313],
    ['moderate', 2580],
    ['high', 2847],
  ] as const;
  /** Each number may be rounded to the nearest 10. */
  const near = (kcal: number, expected: number) => {
    expect(kcal).toBeGreaterThanOrEqual(expected - 10);
    expect(kcal).toBeLessThanOrEqual(expected + 10);
  };

  it.each(LEVELS)('[SET-019] goal setup multiplies resting energy by the same step: %s', (activity, burn) => {
    near(energyOf(body({ activity }))!.burnKcal, burn);
  });

  it.each(LEVELS)('[SET-019] Settings and Today hold weight at what goal setup says is burned: %s', (activity) => {
    near(foodTarget(profile({ activity }), 0, NOW)!.kcal, energyOf(body({ activity }))!.burnKcal);
  });

  it.each([
    ['low', 'moderate'],
    ['moderate', 'high'],
  ] as const)('[SET-019] the daily plan moves as much from %s to %s as goal setup does', (from, to) => {
    // The plan adds the same food for training to both, so only the step between them is compared.
    const planned = (activity: Profile['activity']) =>
      dailyPlan({
        today: '2026-06-15',
        history: [],
        results: [],
        sessions: [],
        profile: profile({ activity }),
        prefs: { onSkippedWorkout: null, onMissedFood: 'let-go', snoozed: {} },
        sleepNeedMin: 480,
        overYesterdayKcal: null,
        now: NOW,
      }).food!.kcal;
    const burned = (activity: Body['activity']) => energyOf(body({ activity }))!.burnKcal;
    near(planned(to) - planned(from), burned(to) - burned(from));
  });
});
