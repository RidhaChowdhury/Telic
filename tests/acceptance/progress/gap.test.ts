import { progressPage } from '@/domain/trend';

import { aPerson, day, EIGHT_WEEKS, FALLING, steady } from './person';

/** The stretches of the chart are described in person.ts: each is one line, with nothing drawn between two of them. */
const without = (...missing: number[]) => FALLING.filter((m) => !missing.some((n) => m.day === day(n)));
const from = (first: number, count: number) => Array.from({ length: count }, (_, i) => first + i);
const stretches = (measures: typeof FALLING) =>
  progressPage(aPerson({ measures })).chart.trend.map((line) => [line[0]?.day, line.at(-1)?.day]);
const WHOLE = [EIGHT_WEEKS[0], EIGHT_WEEKS.at(-1)];

describe('days without a weigh-in', () => {
  it('[PROG-004] after 8 weeks of weigh-ins the trend is one line', () => {
    expect(stretches(FALLING)).toEqual([WHOLE]);
  });

  it('[PROG-004] 10 days without one leave a gap between two lines', () => {
    expect(stretches(without(...from(37, 10)))).toEqual([
      [day(0), day(36)],
      [day(47), day(56)],
    ]);
  });

  it('[PROG-004] nothing is drawn on those 10 days', () => {
    const missing = from(37, 10).map(day);
    const { trend } = progressPage(aPerson({ measures: without(...from(37, 10)) })).chart;
    expect(trend.flat().filter((p) => missing.includes(p.day))).toEqual([]);
  });

  it('[PROG-004] the gap stays open too when the weight is the same before and after it', () => {
    const measures = steady(
      77.8,
      EIGHT_WEEKS.filter((_, n) => n < 37 || n > 46),
    );
    expect(stretches(measures)).toHaveLength(2);
  });

  it('[PROG-004] two such gaps leave three lines', () => {
    expect(stretches(without(...from(10, 10), ...from(37, 10)))).toHaveLength(3);
  });

  it('[PROG-004] the line ends at the last weigh-in, and does not go on to today', () => {
    expect(stretches(without(...from(47, 10)))).toEqual([[day(0), day(46)]]);
  });

  it('[PROG-004] a day off, or a weigh-in every other day, does not cut the line', () => {
    expect(stretches(without(20))).toEqual([WHOLE]);
    expect(stretches(without(...from(0, 28).map((n) => n * 2 + 1)))).toEqual([WHOLE]);
  });
});
