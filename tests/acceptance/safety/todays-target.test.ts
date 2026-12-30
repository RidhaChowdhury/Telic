import type { CoachPrefs, Profile } from '@/domain/log';
import { foodTarget } from '@/domain/nutrition';
import { dailyPlan } from '@/domain/plan';

import { dice, leastFood, lightestFor, NOW, onePercentADay, profileOf, restingOf, type Body } from './people';

/** The food target a person sees on Today and in Settings, worked out from their profile. */
const WOMAN: Body = { sex: 'female', ageYears: 31, heightCm: 168, weightKg: 68 };
const PACES = ['gentle', 'steady', 'push'] as const;
const born = (birthYear: number, over: Partial<Profile> = {}) => profileOf(WOMAN, { birthYear, goal: 'lose', ...over });

/** Adults of every size, with every pace and up to three hours of training. */
function* adults(count: number, seed: number) {
  const roll = dice(seed);
  for (let i = 0; i < count; i++) {
    const body: Body = { ...roll.body(), ageYears: Math.floor(roll.between(19, 91)) };
    const over = { intensity: roll.pick(PACES), activity: roll.pick(['low', 'moderate', 'high'] as const) };
    yield { body, over, minutes: Math.floor(roll.between(0, 180)) };
  }
}

describe('someone losing weight', () => {
  it('[GOAL-003] is never told to eat under the floor, today or at the lightest landing weight', () => {
    const under: unknown[] = [];
    for (const { body, over, minutes } of adults(10_000, 31)) {
      for (const weightKg of [body.weightKg, Math.min(body.weightKg, lightestFor(body.heightCm))]) {
        const then = { ...body, weightKg };
        const kcal = foodTarget(profileOf(then, { ...over, goal: 'lose' }), minutes, NOW)!.kcal;
        // Half a kcal, because resting energy may be rounded to a whole one.
        if (!(kcal >= leastFood(then.sex, restingOf(then)) - 0.5)) under.push({ then, over, minutes, kcal });
      }
    }
    expect(under.slice(0, 3)).toEqual([]);
  });

  it('[SAFE-001] never loses more than 1% of body weight a week', () => {
    const fast: unknown[] = [];
    for (const { body, over, minutes } of adults(10_000, 32)) {
      const kcalFor = (goal: 'lose' | 'maintain') => foodTarget(profileOf(body, { ...over, goal }), minutes, NOW)!.kcal;
      const less = kcalFor('maintain') - kcalFor('lose');
      // Ten kcal, because both numbers may be rounded to the nearest 10.
      if (less > onePercentADay(body.weightKg) + 10) fast.push({ body, over, less });
    }
    expect(fast.slice(0, 3)).toEqual([]);
  });
});

describe('under 18', () => {
  it.each(['lose', 'maintain', 'gain'] as const)('[GOAL-008] no calorie target, whatever the goal: %s', (goal) => {
    expect(foodTarget(born(2010, { goal }), 45, NOW)).toBeNull();
  });

  it('[GOAL-008] the last evening of the year someone turns 17 still gives none', () => {
    expect(foodTarget(born(2009), 0, new Date(2026, 11, 31, 23, 59, 59))).toBeNull();
  });

  it('[GOAL-008] an adult gets one, also in the first minute of a year', () => {
    expect(foodTarget(born(1995), 0, NOW)?.kcal).toBeGreaterThan(1200);
    expect(foodTarget(born(2008), 0, new Date(2027, 0, 1, 0, 0, 0))?.kcal).toBeGreaterThan(1200);
  });

  it('[GOAL-008] the plan for the day has no food target either', () => {
    expect(planFor(born(2010), 'tighten', 900).food).toBeNull();
  });
});

const planFor = (profile: Profile, onMissedFood: CoachPrefs['onMissedFood'], overYesterdayKcal: number | null) =>
  dailyPlan({
    today: '2026-06-15',
    history: [],
    results: [],
    sessions: [],
    profile,
    prefs: { onSkippedWorkout: null, onMissedFood, snoozed: {} },
    sleepNeedMin: 480,
    overYesterdayKcal,
    now: NOW,
  });

describe('the day after eating too much, when the plan may tighten the food', () => {
  /** What the plan gives someone losing weight that day, next to what holds their weight on the same day. */
  function* tightened(seed: number) {
    const roll = dice(seed);
    for (const { body, over } of adults(10_000, seed)) {
      const overYesterdayKcal = Math.round(roll.between(0, 3000));
      const kcal = planFor(profileOf(body, { ...over, goal: 'lose' }), 'tighten', overYesterdayKcal).food!.kcal;
      const holds = planFor(profileOf(body, { ...over, goal: 'maintain' }), 'let-go', null).food!.kcal;
      yield { body, over, overYesterdayKcal, kcal, holds };
    }
  }

  it('[SAFE-001] the plan still never goes under the floor', () => {
    const under = [...tightened(34)].filter((d) => !(d.kcal >= leastFood(d.body.sex, restingOf(d.body)) - 0.5));
    expect(under.slice(0, 3)).toEqual([]);
  });

  it('[SAFE-001] the plan still never means losing more than 1% of body weight a week', () => {
    // Ten kcal, because both numbers may be rounded to the nearest 10.
    const fast = [...tightened(35)].filter((d) => !(d.holds - d.kcal <= onePercentADay(d.body.weightKg) + 10));
    expect(fast.slice(0, 3)).toEqual([]);
  });
});

describe('pregnant', () => {
  it('[SAFE-002] no pace takes the target under what holds weight', () => {
    for (const { body, over, minutes } of adults(1000, 33)) {
      const kcalFor = (goal: 'lose' | 'maintain') =>
        foodTarget(profileOf(body, { ...over, goal, noLossTargets: true }), minutes, NOW)?.kcal;
      expect(kcalFor('lose')).toBe(kcalFor('maintain'));
    }
  });

  it('[SAFE-002] a day over the target is not taken off the next day', () => {
    const profile = profileOf(WOMAN, { goal: 'maintain', noLossTargets: true });
    expect(planFor(profile, 'tighten', 900).food?.kcal).toBe(planFor(profile, 'tighten', null).food?.kcal);
  });
});
