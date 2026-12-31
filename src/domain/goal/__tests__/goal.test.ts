import { DEFAULT_PROFILE } from '../../log';
import { foodTarget } from '../../nutrition';
import { limitFoodTarget } from '../../safety';
import { cutPace, cutPath, energyOf, foodGap, type GoalBody } from '..';

/** Burns so much that only 1% a week can stop a cut. */
const heavy = {
  sex: 'male',
  ageYears: 40,
  heightCm: 178,
  weightKg: 90,
  restingKcal: 1900,
  burnKcal: 3600,
  noLossTargets: false,
} as const;
/** The same, with this much food between what is burned and the floor. 0.05% a week takes 49.5 kcal a day. */
const withRoom = (kcal: number) => ({ ...heavy, burnKcal: heavy.restingKcal + kcal });

describe('the numbers of a body', () => {
  it('shows the same protein in goal setup as in Settings', () => {
    const body = { sex: 'female', heightCm: 168, weightKg: 68.3, activity: 'low' } as const;
    const shown = foodTarget({ ...DEFAULT_PROFILE, ...body, birthYear: 1995 }, 0, new Date('2026-06-15T12:00:00'))!.proteinG;
    expect(energyOf({ ...body, ageYears: 31 })!.proteinG).toBe(shown);
  });

  it('rounds the least food up, never down', () => {
    // Rests at 1,784.75.
    expect(energyOf({ sex: 'male', ageYears: 24, heightCm: 178, weightKg: 78.725, activity: 'low' })!.leastKcal).toBe(1785);
  });
});

describe('the pace of a new cut', () => {
  it.each([
    [600, 0.4, 0.6],
    [550, 0.4, 0.55],
    [450, 0.35, 0.45],
    [100, 0.05, 0.1],
    [50, 0.05, 0.05],
  ])('stays a range where a limit slows it: room for %s kcal', (room, low, high) => {
    const pace = cutPace(withRoom(room))!;
    expect(pace.low).toBeCloseTo(low, 6);
    expect(pace.high).toBeCloseTo(high, 6);
  });

  it('is none under one step of the ruler', () => {
    expect(cutPace(withRoom(49))).toBeNull();
  });
});

describe('the food gap', () => {
  it('is never past the floor or 300 kcal, to the calorie', () => {
    expect(foodGap(withRoom(120), 'recomp', 10)!.kcal).toBeLessThanOrEqual(120);
    expect(foodGap({ ...heavy, burnKcal: 3001 }, 'maingain', 10)!.kcal).toBeLessThanOrEqual(300);
    expect(foodGap({ ...heavy, burnKcal: 3000 }, 'maingain', 10)).toEqual({ pct: 10, kcal: 300, eatKcal: 3300 });
  });

  it('is nothing for somebody who burns less than the least food, and for a pace that is no number', () => {
    expect(foodGap({ ...heavy, restingKcal: 1200, burnKcal: 1450 }, 'recomp', 5)).toMatchObject({ pct: 0, kcal: 0 });
    expect(foodGap(heavy, 'maingain', Number.NaN)).toBeNull();
  });

  /** What the safety rules are told about somebody whose numbers come from energyOf. */
  const known = (body: GoalBody) => ({ ...body, ...energyOf(body)!, noLossTargets: false });

  it('says to eat the least food, not what is burned, where less than that is burned', () => {
    // Burns 1,074 and may not eat under 1,200.
    const small = known({ sex: 'female', ageYears: 80, heightCm: 150, weightKg: 45, activity: 'low' });
    expect(small.burnKcal).toBeLessThan(1075);
    expect(foodGap(small, 'recomp', 5)).toEqual({ pct: 0, kcal: 0, eatKcal: 1200 });
    expect(foodGap(small, 'maingain', 5)).toMatchObject({ pct: 5, eatKcal: 1200 });
  });

  it('says to eat what is burned and the gap, where no limit is near', () => {
    expect(foodGap(heavy, 'recomp', 5)).toEqual({ pct: 5, kcal: 180, eatKcal: 3420 });
    expect(foodGap(heavy, 'maingain', 5)).toEqual({ pct: 5, kcal: 180, eatKcal: 3780 });
  });

  it('never says to eat less than the safety rules allow, for every size, age and activity', () => {
    const wrong: unknown[] = [];
    for (const sex of ['male', 'female'] as const)
      for (const activity of ['low', 'moderate', 'high'] as const)
        for (let ageYears = 18; ageYears <= 90; ageYears += 9)
          for (let heightCm = 140; heightCm <= 200; heightCm += 10)
            for (let weightKg = 36; weightKg <= 156; weightKg += 8)
              for (const direction of ['recomp', 'maingain'] as const) {
                const who = known({ sex, activity, ageYears, heightCm, weightKg });
                const gap = foodGap(who, direction, 10);
                // Nothing to lose, so no recomp.
                if (gap === null) continue;
                if (limitFoodTarget(who, gap.eatKcal).why !== null || gap.eatKcal < who.leastKcal) wrong.push({ who, gap });
              }
    expect(wrong.slice(0, 3)).toEqual([]);
  });

  it('has no number while the least food is not known', () => {
    expect(foodGap({ ...heavy, restingKcal: null }, 'maingain', 5)).toBeNull();
  });
});

describe('the path of a cut', () => {
  const pace = { low: 0.4, high: 0.6 };

  it('has a point for each week, and none twice where a cut ends on a whole week', () => {
    const { line } = cutPath(heavy, { landKg: 90 * 0.995 ** 4, pace: { low: 0.5, high: 0.5 }, holds: true })!;
    expect(line.map((p) => Math.round(p.week * 1000) / 1000)).toEqual([0, 1, 2, 3, 4]);
  });

  it('counts every hold as 2 weeks, also on the early date', () => {
    const cut = { landKg: 80, pace };
    const on = cutPath(heavy, { ...cut, holds: true })!;
    const off = cutPath(heavy, { ...cut, holds: false })!;
    // 19.6 weeks of losing at 0.6%, 23.5 at 0.5% and 32.2 at 0.365%.
    expect(on.earlyWeeks - off.earlyWeeks).toBeCloseTo(4, 6);
    expect(on.weeks - off.weeks).toBeCloseTo(4, 6);
    expect(on.lateWeeks - off.lateWeeks).toBeCloseTo(6, 6);
  });

  it('does not go faster when the two ends are the wrong way round', () => {
    const { earlyWeeks, weeks } = cutPath(heavy, { landKg: 85, pace: { low: 0.6, high: 0.4 }, holds: false })!;
    expect(weeks).toBeCloseTo(earlyWeeks, 6);
    expect(earlyWeeks).toBeCloseTo(Math.log(85 / 90) / Math.log(0.996), 6);
  });

  it('is none at a pace so slow that it would not end', () => {
    expect(cutPath(heavy, { landKg: 85, pace: { low: 1e-9, high: 1e-9 }, holds: true })).toBeNull();
    expect(cutPath(heavy, { landKg: 85, pace: { low: 0.05, high: 0.05 }, holds: true })).not.toBeNull();
  });
});
