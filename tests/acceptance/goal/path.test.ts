import { cutPath } from '@/domain/goal';
import { limitGoal } from '@/domain/safety';

import { dice, HEAVY, KG_PER_LB, people, person, PREGNANT, type Person } from './people';

/**
 * The way from today's weight to the landing weight of a cut:
 *
 *   cutPath(person, { landKg, pace: { low, high }, holds })
 *     -> { weeks, earlyWeeks, lateWeeks, holds: [{ from, to }], line: [{ week, weightKg }] }, or null when there may be no cut
 *
 * Every number of weeks counts from today and has the holds in it. `line` is the plan that is drawn, straight between its
 * points, from today's weight at week 0 to the landing weight at `weeks`. `holds` are the holds on that line.
 *
 * The rules, from the owner's drawing (Goal-1-Direction, "The numbers"):
 * - A week at a pace of 0.5% leaves 99.5% of the weight the week began with, so a cut slows down as somebody gets lighter.
 * - The plan never goes faster than `high` or slower than `low`. In between is free.
 * - The early date is `high` all the way. The late date is `low` all the way, or 73% of the middle of the pace when that is
 *   slower, because people lose 73% of what the simple sum says.
 * - With holds on, a hold of 2 weeks follows every 8 weeks of losing while more than 3 weeks of losing are left. That goes for
 *   the plan and for both dates, each by its own weeks of losing. Only on the early date a hold may be 1 or 2 weeks long, the
 *   same for all of them, until the owner has said which.
 * - A pace or landing weight past the limits of `@/domain/safety` is moved to the limit first, once, by today's numbers. The
 *   path does not slow down on the way. Near the landing weight the calorie floor may allow less than the pace asks for. Food
 *   then stays at the floor (GOAL-003), so for a few small people the dates come too early. The owner is asked about that in
 *   docs/build/BLOCKED.md.
 * - At a slow end of 0 the late date would never come. Then there is no path, or one with dates that end.
 */
type Path = NonNullable<ReturnType<typeof cutPath>>;
const tenth = (weeks: number) => Math.round(weeks * 10) / 10;

/** A cut that takes exactly this many weeks of losing, at 0.5% a week from start to end. */
const cutOf = (losingWeeks: number, holds = true) =>
  cutPath(HEAVY, { landKg: 90 * 0.995 ** losingWeeks, pace: { low: 0.5, high: 0.5 }, holds })!;

const weightAt = ({ line }: Path, week: number) => {
  const next = line.findIndex((p) => p.week >= week);
  if (next <= 0) return line[next === 0 ? 0 : line.length - 1]!.weightKg;
  const [a, b] = [line[next - 1]!, line[next]!];
  return a.weightKg + ((b.weightKg - a.weightKg) * (week - a.week)) / (b.week - a.week);
};

/** From 171.6 to 163 lb at 0.4 to 0.6% a week. */
const sample = (holds: boolean) => cutPath(person(), { landKg: 163 * KG_PER_LB, pace: { low: 0.4, high: 0.6 }, holds })!;

describe('the two dates', () => {
  it('[GOAL-011] from 171.6 to 163 lb at 0.4 to 0.6% they are 8.5 and 16.1 weeks out', () => {
    const { earlyWeeks, lateWeeks } = sample(true);
    expect([tenth(earlyWeeks), tenth(lateWeeks)]).toEqual([8.5, 16.1]);
  });

  it('[GOAL-011] the plan lands between the two', () => {
    const { weeks } = sample(true);
    expect(weeks).toBeGreaterThan(8.6);
    expect(weeks).toBeLessThan(16);
  });

  it('[GOAL-011] with holds off only the late one moves, to 14.1', () => {
    const { earlyWeeks, lateWeeks } = sample(false);
    expect([tenth(earlyWeeks), tenth(lateWeeks)]).toEqual([8.5, 14.1]);
  });

  it('[GOAL-011] from 90 to 86 kg at 0.2 to 0.6% the late one goes by 0.2%, with two holds', () => {
    // 73% of the middle is 0.292%, which is faster than 0.2%.
    const { earlyWeeks, lateWeeks } = cutPath(HEAVY, { landKg: 86, pace: { low: 0.2, high: 0.6 }, holds: true })!;
    expect([tenth(earlyWeeks), tenth(lateWeeks)]).toEqual([7.6, 26.7]);
  });

  it('[GOAL-011] a very slow and long cut still has two dates', () => {
    const huge = person({ ageYears: 40, weightKg: 250, restingKcal: 3400, burnKcal: 4900 });
    const { earlyWeeks, lateWeeks } = cutPath(huge, { landKg: 200, pace: { low: 0.05, high: 0.1 }, holds: false })!;
    expect(Math.round(earlyWeeks)).toBe(223);
    expect(Math.round(lateWeeks)).toBe(446);
  });

  it.each([
    ['the landing weight is today’s', { landKg: 90, pace: { low: 0.4, high: 0.6 } }],
    ['the landing weight is above today’s', { landKg: 95, pace: { low: 0.4, high: 0.6 } }],
    ['the pace is zero', { landKg: 85, pace: { low: 0, high: 0 } }],
    ['only the slow end of the pace is zero', { landKg: 85, pace: { low: 0, high: 0.6 } }],
    ['the landing weight is not a number', { landKg: Number.NaN, pace: { low: 0.4, high: 0.6 } }],
  ])('[GOAL-011] there is never a date in the past or without an end: %s', (_, cut) => {
    const path = cutPath(HEAVY, { ...cut, holds: true });
    for (const weeks of path === null ? [] : [path.weeks, path.earlyWeeks, path.lateWeeks]) {
      expect(weeks).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(weeks)).toBe(true);
    }
  });

  it('[GOAL-011] there is no date while the weight is not known', () => {
    const unknown = person({ weightKg: null, restingKcal: null, burnKcal: null });
    expect(cutPath(unknown, { landKg: 74, pace: { low: 0.4, high: 0.6 }, holds: true })).toBeNull();
  });
});

describe('the holds', () => {
  it.each([
    [7.5, []],
    [10.9, []],
    [11.1, [[8, 10]]],
    [18.9, [[8, 10]]],
    [
      19.1,
      [
        [8, 10],
        [18, 20],
      ],
    ],
    [
      27.1,
      [
        [8, 10],
        [18, 20],
        [28, 30],
      ],
    ],
  ])('[GOAL-010] a cut with %s weeks of losing rests in these weeks: %j', (losing, expected) => {
    const { weeks, holds } = cutOf(losing);
    expect(holds.map(({ from, to }) => [tenth(from), tenth(to)])).toEqual(expected);
    expect(weeks).toBeCloseTo(losing + 2 * expected.length, 1);
  });

  /** The early date of a cut that takes exactly this many weeks of losing at its fast end, 0.6% a week. */
  const earlyOf = (losingWeeks: number, holds: boolean) =>
    cutPath(HEAVY, { landKg: 90 * 0.994 ** losingWeeks, pace: { low: 0.3, high: 0.6 }, holds })!.earlyWeeks;

  it.each([
    [10.5, 0],
    [14, 1],
    [22, 2],
    [30, 3],
  ])('[GOAL-010] the early date after %s weeks of losing has %s holds of 1 or 2 weeks in it', (losing, holds) => {
    const early = earlyOf(losing, true);
    const off = [losing + holds, losing + 2 * holds].map((weeks) => Math.abs(early - weeks));
    expect(Math.min(...off)).toBeLessThan(0.05);
  });

  it.each([14, 22, 30])('[GOAL-010] with holds off the early date is just the %s weeks of losing', (losing) => {
    expect(earlyOf(losing, false)).toBeCloseTo(losing, 1);
  });

  it('[GOAL-010] weight stays level in a hold, and falls before and after it', () => {
    const path = cutOf(19.1);
    const at = [0, 8, 10, 18, 20, path.weeks].map((week) => weightAt(path, week));
    // 8 weeks at 0.5% leave 96.07%.
    const after = (losingWeeks: number) => 90 * 0.995 ** losingWeeks;
    [after(0), after(8), after(8), after(16), after(16), after(19.1)].forEach((kg, i) => expect(at[i]).toBeCloseTo(kg, 1));
  });

  it('[GOAL-010] turning holds off removes them, and the cut ends sooner', () => {
    const { weeks, holds, lateWeeks } = cutOf(27.1, false);
    expect(holds).toEqual([]);
    expect(weeks).toBeCloseTo(27.1, 1);
    expect(lateWeeks).toBeLessThan(cutOf(27.1).lateWeeks - 5);
  });

  it('[GOAL-010] turning holds off leaves no level stretch in the line', () => {
    const path = cutOf(27.1, false);
    const level = Array.from({ length: 27 }, (_, week) => week).filter((w) => weightAt(path, w) - weightAt(path, w + 1) < 0.1);
    expect(level).toEqual([]);
  });

  it('[GOAL-010] at a pace with two ends the plan’s own weeks of losing decide', () => {
    const { between } = dice(10);
    const wrong: unknown[] = [];
    for (let i = 0; i < 500; i++) {
      const cut = { landKg: between(60, 88), pace: { low: between(0.2, 0.5), high: between(0.5, 0.9) }, holds: true };
      const { weeks, holds } = cutPath(HEAVY, cut)!;
      const losing = weeks - 2 * holds.length;
      // More than 3 weeks were left at the last hold, and no more than 3 where the next one would come.
      const enough = holds.length === 0 || losing - 8 * holds.length > 2.95;
      if (!enough || losing - 8 * (holds.length + 1) > 3.05) wrong.push({ cut, weeks, holds });
    }
    expect(wrong.slice(0, 3)).toEqual([]);
  });
});

describe('the limits', () => {
  const fast = (landKg: number) => ({ landKg, pace: { low: 3, high: 5 }, holds: false });

  it('[SAFE-001] a pace past the limit is not planned', () => {
    // 0.9% a week is where the food of the sample person reaches the floor.
    const slowest = Math.log(person().weightKg! / 70) / -Math.log(1 - 0.009);
    const { weeks, earlyWeeks, lateWeeks } = cutPath(person(), fast(70))!;
    for (const w of [weeks, earlyWeeks, lateWeeks]) expect(w).toBeGreaterThan(slowest - 0.05);
  });

  it('[GOAL-006] the line does not go under a body mass index of 18.5', () => {
    const { line } = cutPath(person(), fast(30))!;
    expect(Math.min(...line.map((p) => p.weightKg))).toBeGreaterThanOrEqual(58.48);
  });

  /** What is wrong with a path, or nothing. */
  function faults(p: Person, path: Path, asked: { landKg: number; pace: { low: number; high: number } }): string[] {
    const { weeks, earlyWeeks, lateWeeks, line } = path;
    const wrong: string[] = [];
    const { goal } = limitGoal(p, { direction: 'lose', landKg: asked.landKg, pacePct: asked.pace.high });
    if (goal === null) return ['a cut for someone who may have none'];
    const limit = goal.pacePct!;
    const [first, last] = [line[0]!, line[line.length - 1]!];
    if (!(first.week === 0 && Math.abs(first.weightKg - p.weightKg!) < 0.01)) wrong.push('does not start today');
    if (!(Math.abs(last.week - weeks) < 0.06 && Math.abs(last.weightKg - goal.landKg!) < 0.05)) wrong.push('does not land');
    if (line.some((q, i) => i > 0 && q.week <= line[i - 1]!.week)) wrong.push('goes back in time');
    if (!(earlyWeeks <= weeks + 0.05 && weeks <= lateWeeks + 0.05)) wrong.push('is not between its two dates');
    if (earlyWeeks < Math.log(p.weightKg! / goal.landKg!) / -Math.log(1 - limit / 100) - 0.06) wrong.push('early date too soon');
    for (let week = 0; week + 1 <= weeks; week++) {
      const [before, after] = [weightAt(path, week), weightAt(path, week + 1)];
      if (after > before + 1e-6) wrong.push(`gains in week ${week}`);
      if (before - after > before * (limit / 100) + 0.02) wrong.push(`too fast in week ${week}`);
    }
    return wrong;
  }

  it('[SAFE-001] 10,000 people, any pace and landing weight: no line falls faster than the limit', () => {
    const { between, pick } = dice(11);
    const wrong = people(10_000, 11).flatMap((p) => {
      const low = between(0.3, 1);
      const asked = { landKg: p.weightKg! * between(0.75, 0.99), pace: { low, high: low + between(0, 1) } };
      const path = cutPath(p, { ...asked, holds: pick([true, false]) });
      // No path only where the safety rules leave nothing to lose.
      if (path === null) {
        const { goal } = limitGoal(p, { direction: 'lose', landKg: asked.landKg, pacePct: asked.pace.high });
        return goal !== null && goal.landKg! < p.weightKg! - 0.01 ? [{ fault: 'no path for an allowed cut', p, asked }] : [];
      }
      return faults(p, path, asked).map((fault) => ({ fault, p, asked }));
    });
    expect(wrong.slice(0, 3)).toEqual([]);
  });
});

describe('when nothing may be lost', () => {
  const cut = { landKg: 62, pace: { low: 0.4, high: 0.6 }, holds: true };

  it('[SAFE-002] pregnant, there is no path down, also for a goal that was set before', () => {
    expect(cutPath(PREGNANT, cut)).toBeNull();
    expect(cutPath({ ...PREGNANT, noLossTargets: false }, cut)).not.toBeNull();
  });

  it('[SAFE-002] for none of 1,000 pregnant people, at any pace', () => {
    const { between } = dice(22);
    const planned = people(1000, 21, { sex: 'female', noLossTargets: true }).filter((p) => {
      const low = between(0.05, 0.9);
      return cutPath(p, { landKg: p.weightKg! * between(0.7, 1), pace: { low, high: low + 0.1 }, holds: true }) !== null;
    });
    expect(planned.slice(0, 3)).toEqual([]);
  });

  it('[GOAL-008] under 18 there is no path and no date', () => {
    expect(cutPath(person({ ageYears: 17 }), { ...cut, landKg: 74 })).toBeNull();
  });
});
