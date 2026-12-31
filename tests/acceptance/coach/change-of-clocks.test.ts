/** @jest-environment ./tests/acceptance/coach/houston-time.js */
import { addDays } from '@/domain/dates';

import { days, daysOf, fit, hurting, ids, imBack, lifting, sets, sickSince, sport, trip, UPPER } from './week';

/** A phone in Houston. The clocks change on March 14 and on November 7, on the fifth day of these weeks. */
describe.each([
  ['March', '2027-03-10', '2027-03-17'],
  ['November', '2027-11-03', '2027-11-10'],
])('a week with a change of clocks, in %s', (_, first, eighth) => {
  const uppers = days(first, 9).map((day) => lifting(day, UPPER));
  const after = [eighth, addDays(eighth, 1)];

  it('[COACH-004] the lifts are out for 7 days', () => {
    const now = fit(uppers, [hurting('shoulder', first)]);
    expect(daysOf(now.filter((s) => ids(s)!.includes('bench-press')))).toEqual(after);
  });

  it('[COACH-007] the easier week is 7 days', () => {
    const now = fit(uppers, imBack([sickSince(addDays(first, -3))], first));
    expect(daysOf(now.filter((s) => sets(s)![0] === 4))).toEqual(after);
  });

  it('[COACH-008] the normal plan is back the day after the trip', () => {
    const now = fit(uppers, [trip(first, addDays(first, 6))]);
    expect(daysOf(now.filter((s) => ids(s)!.includes('bench-press')))).toEqual(after);
  });

  it('[COACH-004] other sports are out for the same 7 days', () => {
    const swims = days(first, 9).map((day) => sport(day, 'swim'));
    expect(daysOf(fit(swims, [hurting('shoulder', first)]))).toEqual(after);
  });
});
