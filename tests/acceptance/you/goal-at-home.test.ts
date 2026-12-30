/** @jest-environment ./tests/acceptance/you/houston-time.js */
import { rowOf, wantsV5 } from './person';

/** A goal ends on a day of the calendar. This phone is in Houston, where that day begins hours later than in London. */
it.each([
  ['the first of the month', '2027-04-01'],
  ['the last of the month', '2027-04-30'],
])('[AVA-001] in Houston, a goal for %s names that month', (_, by) => {
  expect(rowOf('goal', wantsV5(by)).title).toBe('V5 by April');
});

it.each([
  ['the clocks go forward', '2027-03-14', 'V5 by March'],
  ['the clocks go back', '2027-11-07', 'V5 by November'],
])('[AVA-001] in Houston, a goal for the day %s names that month', (_, by, title) => {
  expect(rowOf('goal', wantsV5(by)).title).toBe(title);
});
