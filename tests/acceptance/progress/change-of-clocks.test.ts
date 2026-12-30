/** @jest-environment ./tests/acceptance/progress/houston-time.js */
import { progressPage, stepHandle, weightTrend } from '@/domain/trend';

import { aPerson, day, EIGHT_WEEKS, FALLING, steady, weighed } from './person';

/** A phone in Houston. In the night to November 1, 2026, 02:00 becomes 01:00: day 7 of the 8 weeks has 25 hours. */
describe('over the change of clocks', () => {
  it('[PROG-001] every morning with a weigh-in is in the trend once', () => {
    expect(new Date(2026, 9, 31).getTimezoneOffset()).toBe(300);
    expect(weightTrend(FALLING).map((p) => p.day)).toEqual(EIGHT_WEEKS);
  });

  it('[PROG-001] a weigh-in just before midnight counts for that day, not for the next one', () => {
    // 11:40 PM on day 13 is already day 14 in UTC. The one on the morning of day 14 is another day.
    const late = weighed(day(13), 77.8, '05:40', { at: `${day(14)}T05:40:00.000Z` });
    const trend = weightTrend([...steady(77.8, EIGHT_WEEKS.slice(0, 13)), late, weighed(day(14), 77.8, '13:00')]);
    expect(trend.map((p) => p.day)).toEqual(EIGHT_WEEKS.slice(0, 15));
  });

  it('[PROG-002] a week later or earlier is the same weekday', () => {
    const { handle } = progressPage(aPerson({ since: day(4) }));
    expect(stepHandle(handle!, 'up')).toBe(day(11));
    expect(stepHandle({ ...handle!, day: day(11) }, 'down')).toBe(day(4));
  });

  it('[PROG-004] the longer day does not cut the line of the trend', () => {
    expect(progressPage(aPerson()).chart.trend).toHaveLength(1);
  });
});
