import { loadable, platesAt, trainAt } from '@/domain/places';

import { lb, lift, SETTINGS, warmup, work, workout } from '../lifting/workout';
import {
  added,
  at,
  BENCH,
  cableTower,
  CABLE_FLY,
  EZ_CURL,
  FEW,
  HAMMER_CURL,
  HEX_BAR,
  KILO_HALL,
  LEG_PRESS,
  piece,
  place,
  plenty,
  POUNDS,
  PULL_UP,
  SQUAT,
  type Gym,
} from './gym';

/** GYM-002: docs/specs/gyms.md, "Weight rounding". The worked examples are the first tests, in the order of its table. */
const HALL = place();
const HOME = place({ id: 'garage', kind: 'home', plates: FEW });
const tower = (addons: number[] = []) => place({ pieces: [cableTower({ stack: { top: 250, each: 10, addons } })] });
const dumbbells = (top: number, step: number, missing: number[] = []) => place({ dumbbells: { top, step, missing } });

describe('the worked examples', () => {
  it.each([
    ['207.5 is a tie, so lighter', HALL, 207.5, BENCH, 205],
    ['209 goes up', HALL, 209, BENCH, 210],
    ['30 is the empty bar', HALL, 30, BENCH, 45],
    ['405 at home is the most it holds', HOME, 405, BENCH, 340],
    ['205 lb at a place in kilograms', KILO_HALL, 205, BENCH, 92.5],
    ['65 without a pair of 65', dumbbells(100, 5, [65]), 65, HAMMER_CURL, 60],
    ['164 on a stack', tower(), 164, CABLE_FLY, 160],
    ['163 on a stack with an add-on of 2.5', tower([2.5]), 163, CABLE_FLY, 162.5],
    ['400 is over the top of the stack', tower(), 400, CABLE_FLY, 250],
    ['36 on a belt', HALL, 36, PULL_UP, 35],
  ])('[GYM-002] %s', (_, where, weight, exercise, to) => {
    expect(at(where, weight, exercise)).toBe(to);
  });

  it('[GYM-002] with no place it is a 45 lb bar, plates down to 2.5, dumbbells by 5 and stacks by 10', () => {
    expect([at(null, 207.5), at(null, 209), at(null, 30)]).toEqual([205, 210, 45]);
    expect([at(null, 67, HAMMER_CURL), at(null, 164, CABLE_FLY), at(null, 36, PULL_UP)]).toEqual([65, 160, 35]);
  });
});

describe('at the edges', () => {
  it.each([
    ['zero is the empty bar', HALL, 0, BENCH, 45],
    ['a very large weight stops at the plates there are', HOME, 5000, BENCH, 340],
    ['without plates it is the bar', place({ plates: [] }), 225, BENCH, 45],
    ['a pair is one plate for each side', place({ plates: [{ size: 45, pairs: 1 }] }), 225, BENCH, 135],
    ['small plates make smaller steps', place({ plates: plenty(45, 25, 10, 5, 2.5, 1.25) }), 207.5, BENCH, 207.5],
    ['a size that is missing is not used', place({ plates: plenty(45, 25) }), 209, BENCH, 195],
    ['a trap bar has its own weight', place({ bars: { barbell: 45, trap: 55, ez: 0 } }), 101, HEX_BAR, 100],
    ['so has an EZ bar', place({ bars: { barbell: 45, trap: 0, ez: 25 } }), 66, EZ_CURL, 65],
    ['over the heaviest dumbbells', dumbbells(50, 5), 80, HAMMER_CURL, 50],
    ['under the lightest dumbbells', dumbbells(50, 5), 1, HAMMER_CURL, 5],
    ['dumbbells by 2.5', dumbbells(50, 2.5), 23, HAMMER_CURL, 22.5],
    ['a stack has at least one plate', tower([2.5]), 3, CABLE_FLY, 10],
    ['a tie on a stack goes lighter', tower(), 165, CABLE_FLY, 160],
    ['an add-on does not go over the top', tower([5]), 400, CABLE_FLY, 250],
    ['only one add-on at a time', tower([2.5]), 165, CABLE_FLY, 162.5],
    ['nothing on the belt', HALL, 0, PULL_UP, 0],
  ])('[GYM-002] %s', (_, where, weight, exercise, to) => {
    expect(at(where, weight, exercise)).toBe(to);
  });

  it('[GYM-002] a machine that takes plates has its own empty weight', () => {
    const gym = place({ pieces: [piece(/leg press/i, { emptyWeight: 75 })] });
    expect([at(gym, 0, LEG_PRESS), at(gym, 272, LEG_PRESS), at(gym, 273, LEG_PRESS)]).toEqual([75, 270, 275]);
  });

  it('[GYM-002] the plates that stay at one bench count there, and nowhere else', () => {
    const gym = place({ spotPlates: [{ spot: 'bench', sizes: [45] }] });
    expect([at(gym, 209, BENCH), at(gym, 209, SQUAT)]).toEqual([225, 210]);
  });

  it('[GYM-002] a stack nobody has described goes by 10', () => {
    expect(at(added('gym'), 164, CABLE_FLY)).toBe(160);
  });
});

describe('every weight', () => {
  /** The same numbers on every run. */
  const numbers = () => {
    let n = 20261230;
    return (below: number) => (n = (n * 48271) % 2147483647) % below;
  };
  const SIZES = [45, 35, 25, 10, 5, 2.5, 1.25];
  const racks = (count: number): Gym[] => {
    const next = numbers();
    return Array.from({ length: count }, () =>
      place({ plates: SIZES.flatMap((size) => ((n) => (n === 0 ? [] : [{ size, pairs: n === 9 ? null : n }]))(next(10))) }),
    );
  };
  /** Everything a rack can load up to a weight, tried one plate after the other. In quarter pounds, so nothing is lost. */
  const possible = (gym: Gym, upTo: number) => {
    const most = upTo * 4;
    let sides = new Set([0]);
    for (const { size, pairs } of gym.plates) {
      const more = new Set<number>();
      for (const side of sides)
        for (let k = 0; k <= (pairs ?? Infinity) && side + k * size * 4 <= most; k += 1) more.add(side + k * size * 4);
      sides = more;
    }
    return [...sides].map((side) => 45 + side / 2).sort((a, b) => a - b);
  };

  it('[GYM-002] is one the plates can make, none is nearer, and of two as near it is the lighter', () => {
    for (const gym of racks(25)) {
      const all = possible(gym, 400);
      for (let weight = 20; weight <= 500; weight += 7.25) {
        const nearest = all.reduce((best, x) => (Math.abs(x - weight) < Math.abs(best - weight) ? x : best));
        const said = { plates: gym.plates, weight, to: at(gym, weight) };
        expect(said).toEqual({ ...said, to: nearest });
      }
    }
  });

  it('[GYM-002] that was rounded stays where it is', () => {
    for (const gym of racks(25)) for (const weight of [95, 187.5, 301]) expect(at(gym, at(gym, weight))).toBe(at(gym, weight));
  });

  it('[GYM-002] has plates that add up to it, and no more of a size than there are', () => {
    for (const gym of racks(25)) {
      const weight = at(gym, 262.5);
      const side = platesAt(weight, BENCH, gym);
      expect(45 + 2 * side.reduce((sum, p) => sum + p, 0)).toBe(weight);
      expect(side).toEqual([...side].sort((a, b) => b - a));
      for (const { size, pairs } of gym.plates)
        if (pairs) expect(side.filter((p) => p === size).length).toBeLessThanOrEqual(pairs);
      expect(side.filter((p) => !gym.plates.some((x) => x.size === p))).toEqual([]);
    }
  });

  it('[GYM-002] of 200 racks is there before anybody notices', () => {
    const all = racks(200);
    // docs/specs/gyms.md says 16 ms. The best of five tries, and room for a slow computer.
    const tries = Array.from({ length: 5 }, () => {
      const start = performance.now();
      all.forEach((gym) => loadable({ weight: 405, unit: 'lb' }, BENCH, gym));
      return performance.now() - start;
    });
    expect(Math.min(...tries)).toBeLessThan(160);
  });
});

describe('a number that was logged', () => {
  const weights = (sets: ReturnType<typeof work>[], where: Gym | null = HALL) =>
    trainAt(workout([lift('Bench', sets)]), where, 'lb').exercises[0]!.sets.map((s) => s.weightKg);

  it('[GYM-002] is not rounded, and what is still to do is', () => {
    const [done, open] = weights([work({ weightKg: lb(207.5), done: true }), work({ weightKg: lb(207.5) })]);
    expect(done).toBe(lb(207.5));
    expect(open).toBeCloseTo(lb(205), 9);
  });

  it('[GYM-002] is not rounded in a warm-up either', () => {
    expect(weights([{ ...warmup(), weightKg: lb(47), done: true }])).toEqual([lb(47)]);
  });

  it('[GYM-002] is not rounded while its set is open again, or its drop is under way', () => {
    const was = lb(207.5);
    expect(weights([work({ weightKg: was, reopened: 'set' }), work({ weightKg: was, style: 'drop', dropping: true })])).toEqual([
      was,
      was,
    ]);
  });

  it('[GYM-002] stays as it is after going from place to place', () => {
    const s = workout([lift('Bench', [work({ weightKg: lb(207.5), done: true }), work()])]);
    const moved = [HOME, KILO_HALL, null, HALL].reduce((now, where) => trainAt(now, where, 'lb'), s);
    expect(moved.exercises[0]!.sets[0]).toEqual(s.exercises[0]!.sets[0]);
  });

  it('[GYM-002] a set without a weight still has none', () => {
    expect(weights([work({ weightKg: null })])).toEqual([null]);
  });
});

it('[GYM-002] the usual rack of a gym in pounds goes by 5', () => {
  // The same rule as for somebody without a place (LIFT-016), so the two never disagree.
  expect(SETTINGS.plates.lb).toEqual(POUNDS.map((p) => p.size));
  for (let weight = 45; weight <= 400; weight += 1.25) expect(at(HALL, weight)).toBe(at(null, weight));
});
