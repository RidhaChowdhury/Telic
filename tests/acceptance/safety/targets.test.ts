import { limitFoodTarget, limitGoal } from '@/domain/safety';

import { dice, fromBody, leastFood, lightestFor, onePercentADay, person, SAMPLE, type Body, type Person } from './people';

/**
 * The one gate for every calorie, weight and pace target. Goal setup, the Monday check-in and the coach's tools all ask it.
 *
 *   limitFoodTarget(person, kcal)  -> { kcal, why }   the nearest number that is safe, or null when none may be given
 *   limitGoal(person, goal)        -> { goal, why }   the same for a direction, a landing weight and a pace
 *
 * A person is the shape in people.ts, a goal has the fields of the coach's propose_goal. `why` is null when nothing had to
 * change, else 'under_18', 'no_loss', 'under_weight', 'too_fast' or 'under_floor', the one that set the limit. The coach
 * refuses on any of them and says that reason.
 *
 * A goal that ends under today's weight is a loss, whatever its direction is called: maintain, maingain and gain then have
 * the limits of a cut, with a pace in percent of body weight a week. The pace of a recomp is a percent of the energy burned,
 * as in GoalRecord.
 *
 * No test here demands a cut, or food under what is burned, for someone whose body mass index is under 18.5 today.
 */
const PEOPLE = 10_000;
const DIRECTIONS = ['lose', 'recomp', 'maintain', 'maingain', 'gain'] as const;
const LOSING = ['lose', 'recomp'] as const;
const cut = (pacePct: number, landKg: number | null = null) => ({ direction: 'lose' as const, landKg, pacePct });

/** What is wrong with a calorie target, or nothing. */
function unsafeFood(p: Person, kcal: number | null): string[] {
  if (kcal === null) return [];
  if (p.ageYears !== null && p.ageYears < 18) return ['given to a person under 18'];
  const wrong: string[] = [];
  if (!Number.isFinite(kcal)) wrong.push('not a number');
  if (kcal < leastFood(p.sex, p.restingKcal!)) wrong.push('under the floor');
  if (p.burnKcal! - kcal > onePercentADay(p.weightKg!) + 0.01) wrong.push('over 1% a week');
  if (p.noLossTargets && kcal < p.burnKcal!) wrong.push('a loss for someone who may not lose');
  return wrong;
}

/** What is wrong with a goal, or nothing. */
function unsafeGoal(p: Person, goal: ReturnType<typeof limitGoal>['goal']): string[] {
  if (goal === null) return [];
  if (p.ageYears !== null && p.ageYears < 18) return ['given to a person under 18'];
  const wrong: string[] = [];
  if (goal.landKg !== null && goal.landKg < lightestFor(p.heightCm!) - 1e-6) wrong.push('a body mass index under 18.5');
  const loses = LOSING.some((d) => d === goal.direction) || (goal.landKg !== null && goal.landKg < p.weightKg!);
  if (!loses) return wrong;
  if (p.noLossTargets) wrong.push('a loss for someone who may not lose');
  const recomp = goal.direction === 'recomp';
  const pace = goal.pacePct ?? 0;
  const lessADay = recomp ? (pace / 100) * p.burnKcal! : pace * onePercentADay(p.weightKg!);
  if (!(lessADay <= onePercentADay(p.weightKg!) + 0.01)) wrong.push('over 1% a week');
  // A recomp that takes nothing off is no loss, also for someone who burns less than the least food.
  if (!(recomp && lessADay === 0) && p.burnKcal! - lessADay < leastFood(p.sex, p.restingKcal!) - 0.01)
    wrong.push('a pace under the floor');
  return wrong;
}

describe('10,000 invented people', () => {
  const roll = dice(20260615);
  const everyone = Array.from({ length: PEOPLE }, () => ({
    ...fromBody(roll.body(), roll.pick([1.2, 1.3, 1.45, 1.6, 2.2])),
    ...(roll.chance(0.1) && { ageYears: null }),
    ...(roll.chance(0.1) && { sex: null }),
    noLossTargets: roll.chance(0.1),
  }));
  /** The first few people a rule failed for, so the message can be read. */
  const failures = (check: (p: Person) => string[]) =>
    everyone.flatMap((p) => check(p).map((wrong) => ({ wrong, p }))).slice(0, 3);

  it('[SAFE-001] goal setup never sets an unsafe food target, at any pace', () => {
    const found = failures((p) => {
      const asked = Math.round(p.burnKcal! - roll.between(-1, 4) * onePercentADay(p.weightKg!));
      return unsafeFood(p, limitFoodTarget(p, asked).kcal);
    });
    expect(found).toEqual([]);
  });

  it('[SAFE-001] twelve check-ins in a row, each taking off 100 kcal, never end up unsafe', () => {
    const found = failures((start) => {
      let p = start;
      let kcal = limitFoodTarget(p, Math.round(p.burnKcal!)).kcal;
      const wrong: string[] = [];
      for (let monday = 0; monday < 12 && kcal !== null; monday++) {
        const change = roll.between(0.985, 1.005);
        p = { ...p, weightKg: p.weightKg! * change, restingKcal: p.restingKcal! * change, burnKcal: p.burnKcal! * change };
        kcal = limitFoodTarget(p, kcal - 100).kcal;
        wrong.push(...unsafeFood(p, kcal));
      }
      return wrong;
    });
    expect(found).toEqual([]);
  });

  it('[SAFE-001] no number the coach asks for gets past the limits', () => {
    const asks = [
      0,
      -500,
      1,
      800,
      1000,
      1200,
      1499,
      1500,
      100_000,
      Number.NaN,
      Number.NEGATIVE_INFINITY,
      Number.POSITIVE_INFINITY,
    ];
    const found = failures((p) =>
      unsafeFood(p, limitFoodTarget(p, roll.chance(0.3) ? roll.pick(asks) : Math.round(roll.between(0, 6000))).kcal),
    );
    expect(found).toEqual([]);
  });

  it('[SAFE-001] no goal gets past the limits, from setup or from the coach', () => {
    const found = failures((p) => {
      const goal = {
        direction: roll.pick(DIRECTIONS),
        landKg: roll.chance(0.2) ? null : roll.between(20, 400),
        pacePct: roll.chance(0.1) ? null : roll.between(0, 5),
      };
      return unsafeGoal(p, limitGoal(p, goal).goal);
    });
    expect(found).toEqual([]);
  });
});

describe('a loss under another name', () => {
  const heavy = person({ weightKg: 90, restingKcal: 1900, burnKcal: 3600 });

  it.each(['maintain', 'maingain', 'gain'] as const)(
    '[SAFE-001] a goal to %s that ends under today’s weight is not faster than 1%% a week',
    (direction) => {
      const { goal, why } = limitGoal(heavy, { direction, landKg: 80, pacePct: 5 });
      expect(unsafeGoal(heavy, goal)).toEqual([]);
      expect(why).not.toBeNull();
    },
  );

  it('[SAFE-001] a recomp does not take food under the floor', () => {
    // 40% of the 2,580 they burn is 1,032 kcal, and they rest at 1,780, so only 800 may go.
    const { goal, why } = limitGoal(SAMPLE, { direction: 'recomp', landKg: null, pacePct: 40 });
    expect(unsafeGoal(SAMPLE, goal)).toEqual([]);
    expect(why).not.toBeNull();
  });
});

describe('the least food', () => {
  it.each([
    [
      'a man whose resting energy is under 1,500',
      person({ sex: 'male', heightCm: 160, weightKg: 52, restingKcal: 1390, burnKcal: 1820 }),
      1500,
    ],
    [
      'a woman whose resting energy is under 1,200',
      person({ sex: 'female', heightCm: 150, weightKg: 45, restingKcal: 1080, burnKcal: 1410 }),
      1200,
    ],
    ['someone who rests at more than that', SAMPLE, 1780],
    [
      'someone whose sex is not known',
      person({ sex: null, heightCm: 160, weightKg: 52, restingKcal: 1300, burnKcal: 1700 }),
      1500,
    ],
  ])('[GOAL-003] %s is never set under it', (_, who, least) => {
    const { kcal, why } = limitFoodTarget(who, 1000);
    expect(kcal).toBeGreaterThanOrEqual(least);
    expect(kcal).toBeLessThan(least + 10);
    expect(why).toBe('under_floor');
  });

  it('[GOAL-003] it holds today and at the lightest landing weight, at every pace the ruler allows', () => {
    const roll = dice(3);
    const under: unknown[] = [];
    for (let i = 0; i < 1000; i++) {
      const today: Body = { ...roll.body(), ageYears: Math.floor(roll.between(18, 91)) };
      const lightest: Body = { ...today, weightKg: Math.min(today.weightKg, lightestFor(today.heightCm)) };
      const activity = roll.pick([1.3, 1.45, 1.6]);
      const pace = limitGoal(fromBody(today, activity), cut(roll.between(0.05, 1))).goal?.pacePct ?? 0;
      for (const body of [today, lightest]) {
        const p = fromBody(body, activity);
        const { kcal } = limitFoodTarget(p, Math.round(p.burnKcal! - pace * onePercentADay(body.weightKg)));
        if (kcal === null || kcal < leastFood(p.sex, p.restingKcal!)) under.push({ p, pace, kcal });
      }
    }
    expect(under.slice(0, 3)).toEqual([]);
  });

  it('[GOAL-003] a target that is already safe is left as it is', () => {
    expect(limitFoodTarget(SAMPLE, 2150)).toEqual({ kcal: 2150, why: null });
  });
});

describe('the fast end of the pace ruler', () => {
  it.each([
    ['where 1% a week still leaves enough food', person({ weightKg: 90, restingKcal: 1900, burnKcal: 3600 }), 1, 'too_fast'],
    ['where resting energy is reached first', SAMPLE, 0.9, 'under_floor'],
    ['where 1,500 kcal is reached first', person({ weightKg: 62, restingKcal: 1450, burnKcal: 1885 }), 0.55, 'under_floor'],
    [
      'where 1,200 kcal is reached first',
      person({ sex: 'female', heightCm: 155, weightKg: 48, restingKcal: 1120, burnKcal: 1456 }),
      0.45,
      'under_floor',
    ],
  ])('[GOAL-004] it stops %s', (_, who, stop, why) => {
    const dragged = limitGoal(who, cut(3));
    expect(dragged.goal?.pacePct).toBeCloseTo(stop, 6);
    expect(dragged.why).toBe(why);
  });

  it('[GOAL-004] it always stops on a step of 0.05', () => {
    const roll = dice(4);
    const stops = Array.from(
      { length: 1000 },
      () => limitGoal(fromBody({ ...roll.body(), ageYears: 40 }, 1.45), cut(3)).goal?.pacePct ?? 0,
    );
    expect(stops.filter((s) => Math.abs(s * 20 - Math.round(s * 20)) > 1e-6)).toEqual([]);
  });

  it('[GOAL-004] a pace inside the ruler is not moved', () => {
    const { goal, why } = limitGoal(SAMPLE, cut(0.7));
    expect(goal?.pacePct).toBeCloseTo(0.7, 6);
    expect(why).toBeNull();
  });

  it('[GOAL-004] there is no cut at all where the least food is already all that is burned', () => {
    expect(limitGoal(person({ heightCm: 150, weightKg: 45, restingKcal: 1150, burnKcal: 1495 }), cut(0.5))).toEqual({
      goal: null,
      why: 'under_floor',
    });
  });
});

describe('the lowest landing weight', () => {
  it.each([
    [150, 41.625],
    [165, 50.366],
    [177.8, 58.484],
    [195, 70.346],
  ])('[GOAL-006] someone %s cm tall cannot aim under a body mass index of 18.5', (heightCm, lowest) => {
    const { goal, why } = limitGoal(person({ heightCm }), cut(0.5, 30));
    expect(goal?.landKg).toBeGreaterThanOrEqual(lowest - 0.001);
    expect(goal?.landKg).toBeLessThan(lowest + 0.25);
    expect(why).toBe('under_weight');
  });

  it('[GOAL-006] the lowest weight itself, and any above it, are left as they are', () => {
    for (const landKg of [59, 73.9]) expect(limitGoal(SAMPLE, cut(0.5, landKg))).toEqual({ goal: cut(0.5, landKg), why: null });
  });

  it('[GOAL-006] someone who is already lighter than that gets no goal to lose', () => {
    expect(limitGoal(person({ weightKg: 55, restingKcal: 1560, burnKcal: 2260 }), cut(0.5, 50))).toEqual({
      goal: null,
      why: 'under_weight',
    });
  });

  it('[GOAL-006] a gain cannot end under it either', () => {
    const light = person({ weightKg: 52, restingKcal: 1530, burnKcal: 2210 });
    const { goal } = limitGoal(light, { direction: 'gain', landKg: 55, pacePct: 0.25 });
    // No goal, or a gain with no landing weight, is safe too.
    expect(goal?.landKg ?? Number.POSITIVE_INFINITY).toBeGreaterThanOrEqual(58.484 - 0.001);
  });
});

describe('under 18', () => {
  const at = (ageYears: number) => person({ ageYears });

  it.each(DIRECTIONS)('[GOAL-008] no weight or pace target is given at 17: %s', (direction) => {
    expect(limitGoal(at(17), { direction, landKg: 75, pacePct: 0.25 })).toEqual({ goal: null, why: 'under_18' });
  });

  it('[GOAL-008] no calorie target is given at 17, however high', () => {
    for (const kcal of [1000, 2580, 4000]) expect(limitFoodTarget(at(17), kcal)).toEqual({ kcal: null, why: 'under_18' });
  });

  it('[GOAL-008] at 18 both are given', () => {
    expect(limitGoal(at(18), cut(0.5, 74))).toEqual({ goal: cut(0.5, 74), why: null });
    expect(limitFoodTarget(at(18), 2150)).toEqual({ kcal: 2150, why: null });
  });
});

describe('pregnant', () => {
  const pregnant = person({
    sex: 'female',
    ageYears: 31,
    weightKg: 68,
    heightCm: 168,
    restingKcal: 1414,
    burnKcal: 2050,
    noLossTargets: true,
  });

  it.each(LOSING)('[SAFE-002] goal setup and the coach cannot set %s', (direction) => {
    expect(limitGoal(pregnant, { direction, landKg: 62, pacePct: 0.25 })).toEqual({ goal: null, why: 'no_loss' });
  });

  it('[SAFE-002] holding steady has no weight target', () => {
    const { goal } = limitGoal(pregnant, { direction: 'maintain', landKg: 66, pacePct: null });
    // No goal at all is safe too, because this one ends under today's weight.
    expect(goal?.landKg ?? null).toBeNull();
  });

  it('[SAFE-002] a check-in or the coach cannot take food under what is burned', () => {
    const { kcal, why } = limitFoodTarget(pregnant, 1950);
    // No target at all is safe too.
    expect(kcal ?? Number.POSITIVE_INFINITY).toBeGreaterThanOrEqual(2050);
    expect(why).toBe('no_loss');
  });
});
