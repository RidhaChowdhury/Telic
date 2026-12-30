import { progressPage, weightTrend } from '@/domain/trend';

import { aPerson, day, EIGHT_WEEKS, FALLING, lb, type Measure, steady, TODAY, weighed, WOBBLE } from './person';

/** weightTrend(measures) is described in person.ts. */
const pounds = (kg: number) => kg / lb(1);
/** The trend on the last day it has, in pounds. */
const last = (measures: readonly Measure[]) => pounds(weightTrend(measures).at(-1)?.kg ?? NaN);

const FORTNIGHT = EIGHT_WEEKS.slice(0, 14);
const LEVEL = FORTNIGHT.map((d) => weighed(d, lb(171.6)));
const REAL = FORTNIGHT.map((d, n) => weighed(d, lb(171.6 + WOBBLE[n]!)));
const LOSING = FORTNIGHT.map((d, n) => weighed(d, lb(171.6 - n / 7 + WOBBLE[n]!)));
const odd = (measures: readonly Measure[], at: number, by: number) =>
  measures.map((m, n) => (n === at ? { ...m, value: m.value + lb(by) } : m));

describe('one odd weigh-in', () => {
  it.each([
    ['the weight stays the same', LEVEL],
    ['the scale is never quite the same', REAL],
    ['the weight falls a pound a week', LOSING],
  ])('[PROG-001] of 3 lb, on any of 14 days, moves the trend by less than half a pound when %s', (_, measures) => {
    const moved = measures.flatMap((m, at) =>
      [3, -3].map((by) => ({ day: m.day, by, moved: Math.abs(last(odd(measures, at, by)) - last(measures)) })),
    );
    expect(moved.filter((x) => !(x.moved < 0.5))).toEqual([]);
  });

  it('[PROG-001] of 3 lb this morning, after 8 weeks, moves the trend by less than half a pound', () => {
    const today = FALLING.length - 1;
    expect(Math.abs(last(odd(FALLING, today, 3)) - last(FALLING))).toBeLessThan(0.5);
  });
});

/** A trend that never moved would pass the tests above. These say that it is about the person's weight. */
describe('the trend', () => {
  it('[PROG-001] is the weight itself when that never changes', () => {
    const trend = weightTrend(steady(77.8));
    expect(trend.length).toBeGreaterThan(0);
    for (const { kg } of trend) expect(kg).toBeCloseTo(77.8, 6);
  });

  it('[PROG-001] follows a real change of a pound a week, and is never far behind it', () => {
    const trend = weightTrend(FALLING);
    const at = (n: number) => pounds(trend.find((p) => p.day === day(n))?.kg ?? NaN);
    expect(at(28) - at(56)).toBeGreaterThan(3.4);
    expect(at(28) - at(56)).toBeLessThan(4.6);
    // 180 lb at the start and a pound less every week is 172 lb today.
    expect(Math.abs(at(56) - 172)).toBeLessThan(1.5);
  });

  it('[PROG-001] counts only the later of two weigh-ins on one day', () => {
    const before = steady(77.8, FORTNIGHT.slice(0, 13));
    const again = [weighed(FORTNIGHT[13]!, 83, '07:00'), weighed(FORTNIGHT[13]!, 77.8, '07:05')];
    expect(last([...before, ...again])).toBeCloseTo(pounds(77.8), 6);
    expect(last([...before, ...again.reverse()])).toBeCloseTo(pounds(77.8), 6);
  });

  it('[PROG-001] is the same in whatever order the weigh-ins come', () => {
    expect(weightTrend([...FALLING].reverse())).toEqual(weightTrend(FALLING));
  });

  it('[PROG-001] is about weight only, not about a waist or body fat', () => {
    const others = FORTNIGHT.flatMap((d) => [
      weighed(d, 84, '07:20', { kind: 'waist' }),
      weighed(d, 19, '07:21', { kind: 'body-fat' }),
    ]);
    expect(weightTrend([...REAL, ...others])).toEqual(weightTrend(REAL));
  });

  it('[PROG-001] has no made-up number after no weigh-in, or only one', () => {
    expect(weightTrend([])).toEqual([]);
    for (const { kg } of weightTrend([weighed(TODAY, 77.8)])) expect(kg).toBeCloseTo(77.8, 6);
  });

  it('[PROG-001] is what the chart of Progress draws', () => {
    const { trend } = progressPage(aPerson({ measures: FALLING })).chart;
    expect(trend.flat()).toEqual(weightTrend(FALLING));
  });
});
