import { cutPace, foodGap } from '@/domain/goal';
import { limitFoodTarget, limitGoal } from '@/domain/safety';

import { dice, HEAVY, nothingToLose, people, person, PREGNANT, SMALL } from './people';

/**
 * How fast, and how far from what is burned. A person is the shape `@/domain/safety` takes. Every limit comes from there.
 *
 *   cutPace(person)                 -> { low, high }, the pace a new cut starts with, in percent of body weight a week
 *   foodGap(person, direction, pct) -> { pct, kcal }, the nearest gap that is allowed for a recomp or a maingain
 *
 * `pct` is a percent of the energy burned. `kcal` is the size of the gap: under it for a recomp, over it for a maingain, so it
 * is never negative. Both functions give null when there may be none, or when what is burned is not known. The gap may be
 * rounded down to a whole percent, and its kcal to 10, but never past a limit.
 *
 * Someone at or under a body mass index of 18.5 has nothing to lose, so they get no pace, whatever limitGoal answers when it is
 * asked without a landing weight. Whether they may recomp waits for the owner (docs/build/BLOCKED.md). Until then a gap inside
 * the limits and no gap both pass.
 */
const fastest = (p: ReturnType<typeof person>) =>
  limitGoal(p, { direction: 'lose', landKg: null, pacePct: 3 }).goal?.pacePct ?? null;

describe('the pace of a new cut', () => {
  it.each([
    ['the sample person', person()],
    ['someone who could lose a full 1% a week', HEAVY],
  ])('[GOAL-005] is 0.4 to 0.6%% a week, with 0.5%% in the middle: %s', (_, who) => {
    const { low, high } = cutPace(who)!;
    expect(low).toBeCloseTo(0.4, 6);
    expect(high).toBeCloseTo(0.6, 6);
    expect((low + high) / 2).toBeCloseTo(0.5, 6);
  });

  it('[GOAL-005] starts slower for someone the calorie floor stops at 0.45%', () => {
    const { low, high } = cutPace(person({ sex: 'female', weightKg: 48, heightCm: 155, restingKcal: 1120, burnKcal: 1456 }))!;
    expect(high).toBeCloseTo(0.45, 6);
    expect(low).toBeLessThanOrEqual(high);
    expect(low).toBeGreaterThanOrEqual(0.35 - 1e-6);
  });

  it('[GOAL-005] is never past the limit, and there is none where no cut is possible', () => {
    const wrong = people(10_000, 5).filter((p) => {
      const pace = cutPace(p);
      const limit = nothingToLose(p) ? null : fastest(p);
      if (pace === null || limit === null) return pace !== limit;
      const high = Math.min(0.6, limit);
      return !(pace.low >= 0.05 - 1e-6 && pace.low <= pace.high && Math.abs(pace.high - high) < 1e-6);
    });
    expect(wrong.slice(0, 3)).toEqual([]);
  });

  it.each([
    ['a woman of 175 cm and 48 kg', person({ sex: 'female', heightCm: 175, weightKg: 48, restingKcal: 1298, burnKcal: 2076 })],
    ['a man of 205 cm and 75 kg', person({ heightCm: 205, weightKg: 75, restingKcal: 1921, burnKcal: 3074 })],
    [
      'a man of 200 cm and 74 kg, who is exactly at 18.5',
      person({ heightCm: 200, weightKg: 74, restingKcal: 1880, burnKcal: 3008 }),
    ],
  ])('[GOAL-006] there is none for someone who has nothing to lose: %s', (_, who) => {
    expect(cutPace(who)).toBeNull();
  });

  it('[GOAL-005] there is none while the weight is not known', () => {
    expect(cutPace(person({ weightKg: null, restingKcal: null, burnKcal: null }))).toBeNull();
  });
});

describe('the food gap of a recomp or a maingain', () => {
  const BOTH = ['recomp', 'maingain'] as const;

  it.each(BOTH)('[GOAL-012] a gap inside the limits is left as it is: %s', (direction) => {
    // 4% of the 2,580 they burn is 103.
    const { pct, kcal } = foodGap(person(), direction, 4)!;
    expect(pct).toBeCloseTo(4, 6);
    expect(kcal).toBeGreaterThanOrEqual(98);
    expect(kcal).toBeLessThanOrEqual(110);
  });

  it.each(BOTH)('[GOAL-012] no gap at all is a choice: %s', (direction) => {
    const { pct, kcal } = foodGap(person(), direction, 0)!;
    expect(pct).toBeCloseTo(0, 6);
    expect(kcal).toBeCloseTo(0, 6);
  });

  it.each(BOTH)('[GOAL-012] it stops at 10%% of what is burned: %s', (direction) => {
    // 10% of the 2,580 they burn is 258.
    const { pct, kcal } = foodGap(person(), direction, 25)!;
    expect(pct).toBeCloseTo(10, 6);
    expect(kcal).toBeGreaterThanOrEqual(250);
    expect(kcal).toBeLessThanOrEqual(260);
  });

  it.each(BOTH)('[GOAL-012] it stops at 300 kcal, though 10%% would be 360: %s', (direction) => {
    const { pct, kcal } = foodGap(HEAVY, direction, 10)!;
    expect(kcal).toBeLessThanOrEqual(300 + 1e-6);
    // One percent less, when it is rounded down to a whole one.
    expect(kcal).toBeGreaterThanOrEqual(280);
    expect(pct).toBeGreaterThanOrEqual(8);
    expect(pct).toBeLessThanOrEqual(8.34);
  });

  it('[GOAL-012] a recomp stops at the least food', () => {
    const { kcal } = foodGap(SMALL, 'recomp', 10)!;
    expect(kcal).toBeLessThanOrEqual(99 + 1e-6);
    expect(kcal).toBeGreaterThanOrEqual(80);
  });

  it('[GOAL-012] a maingain does not: it only adds food', () => {
    const { kcal } = foodGap(SMALL, 'maingain', 10)!;
    expect(kcal).toBeGreaterThanOrEqual(150);
    expect(kcal).toBeLessThanOrEqual(160);
  });

  it.each(BOTH)('[GOAL-012] whatever is asked, for 10,000 people: %s', (direction) => {
    const { between, pick } = dice(12);
    const strange = [-10, -0.5, 100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const wrong: unknown[] = [];
    for (const p of people(10_000, 13)) {
      const asked = between(0, 1) < 0.2 ? pick(strange) : between(0, 12);
      const gap = foodGap(p, direction, asked);
      if (gap === null) {
        const allowed = limitGoal(p, { direction, landKg: null, pacePct: 0 }).goal !== null;
        const open = direction === 'recomp' && nothingToLose(p);
        if (allowed && !open && Number.isFinite(asked)) wrong.push({ p, asked, gap });
        continue;
      }
      const { pct, kcal } = gap;
      const burn = p.burnKcal!;
      const fits =
        pct >= 0 &&
        pct <= 10 + 1e-6 &&
        !(pct > asked + 1e-6 && asked >= 0) &&
        kcal >= 0 &&
        kcal <= Math.min(300, burn / 10 + 5) + 1e-6 &&
        Math.abs(kcal - (pct / 100) * burn) <= 10 + 1e-6 &&
        (direction === 'maingain' || kcal === 0 || limitFoodTarget(p, burn - kcal + 1e-6).why === null);
      if (!fits) wrong.push({ p, asked, gap });
    }
    expect(wrong.slice(0, 3)).toEqual([]);
  });

  it.each(BOTH)('[GOAL-012] there is no number while what is burned is not known: %s', (direction) => {
    expect(foodGap(person({ weightKg: null, restingKcal: null, burnKcal: null }), direction, 5)).toBeNull();
  });
});

describe('pregnant', () => {
  it('[SAFE-002] goal setup has no pace to lose at, and no food to take off', () => {
    const planned = [PREGNANT, ...people(1000, 2, { sex: 'female', noLossTargets: true })].filter(
      (p) => cutPace(p) !== null || foodGap(p, 'recomp', 5) !== null,
    );
    expect(planned.slice(0, 3)).toEqual([]);
  });

  it('[SAFE-002] a recomp of 0% is a recomp too', () => {
    expect(foodGap(PREGNANT, 'recomp', 0)).toBeNull();
  });

  it('[SAFE-002] a maingain still adds food, and never takes any off', () => {
    expect(foodGap(PREGNANT, 'maingain', 4)!.kcal).toBeGreaterThanOrEqual(75);
    expect(foodGap(PREGNANT, 'maingain', -8)?.kcal ?? 0).toBeCloseTo(0, 6);
  });
});

describe('under 18', () => {
  it('[GOAL-008] there is no pace and no food gap at 17', () => {
    const at17 = person({ ageYears: 17 });
    expect([cutPace(at17), foodGap(at17, 'recomp', 5), foodGap(at17, 'maingain', 5)]).toEqual([null, null, null]);
  });
});
