import { addDays } from '@/domain/dates';
import { afterSession, rotationFrom, upNext, weekStrip, type Program } from '@/domain/lifting';
import { startHere } from '@/domain/lifting/programEdit';

import { appTexts } from '../safety/app-text';
import { program, ROUTINES } from './order';

const nextOn = (p: Program, day: string) => upNext(p, ROUTINES, day)?.routine.name;
/** The names of the days from this one on, with null for rest. */
const ahead = (p: Program, today: string, length: number) =>
  rotationFrom(p, ROUTINES, today, length).map((i) => (i === null ? null : p.days[i]));

describe('a weekly rotation, when a planned day passes with nothing logged', () => {
  /** Upper was done, so Lower is planned for the day after. */
  const afterUpper = (day: string) => afterSession(program(), ROUTINES, 0, day);

  it.each([
    ['in the middle of a week', '2026-12-09'],
    ['over the end of a week', '2026-12-13'],
    ['over the end of a year', '2026-12-30'],
    ['when the clocks go forward', '2026-03-07'],
    ['when the clocks go back', '2026-10-31'],
  ])('[PLAN-011] the day slides to the next one, %s', (_, planned) => {
    const p = afterUpper(addDays(planned, -1));
    expect(nextOn(p, planned)).toBe('Lower');
    expect(nextOn(p, addDays(planned, 1))).toBe('Lower');
    expect(upNext(p, ROUTINES, addDays(planned, 1))?.restToday).toBe(false);
  });

  it('[PLAN-011] the days after it slide with it, and none is left out', () => {
    const p = afterUpper('2026-12-08');
    const order = ['lower', null, 'push', 'pull', 'legs', null, 'upper'];
    expect(ahead(p, '2026-12-09', 7)).toEqual(order);
    expect(ahead(p, '2026-12-10', 7)).toEqual(order);
  });

  it('[PLAN-011] the week shows the passed day without a word about it, and the planned day on today', () => {
    // Wednesday passed with nothing logged. Today is Thursday.
    const week = weekStrip(afterUpper('2026-12-08'), ROUTINES, [{ day: '2026-12-08', title: 'Upper' }], '2026-12-10');
    expect(week.map((d) => d.label)).toEqual(['Rest', 'Upper', 'Rest', 'Lower', 'Rest', 'Push', 'Pull']);
  });

  it('[PLAN-011] no text of the plan calls a day missed or failed', () => {
    const texts = appTexts().filter((t) => /^src\/(app\/plan|app\/plan-builder|ui\/plan|domain\/training)[/.]/.test(t.at));
    // The pages of the plan have to be there, or this says nothing.
    expect(texts.filter((t) => t.at.startsWith('src/ui/plan/')).length).toBeGreaterThan(0);
    expect(texts.filter((t) => /\b(missed|failed)\b/i.test(t.text))).toEqual([]);
  });
});

describe('a split that runs next in line for 8 days', () => {
  const eight = (position = 0) =>
    program({ days: ['upper', 'lower', null, 'push', 'pull', null, 'legs', null], position, lastDay: null });
  const TODAY = '2026-12-09';

  it.each([1, 2, 7, 8, 9, 30])('[GOAL-015] a day that nothing was logged on is still next %s days later', (days) => {
    const p = afterSession(eight(), ROUTINES, 0, addDays(TODAY, -1));
    expect(nextOn(p, TODAY)).toBe('Lower');
    expect(nextOn(p, addDays(TODAY, days))).toBe('Lower');
  });

  it('[GOAL-015] once it is done, the next one is next', () => {
    const late = afterSession(eight(1), ROUTINES, 1, addDays(TODAY, 3));
    expect(nextOn(late, addDays(TODAY, 4))).toBe('Push');
  });

  it('[GOAL-015] doing another day first does not take its place', () => {
    const other = afterSession(eight(1), ROUTINES, 4, TODAY);
    expect(nextOn(other, addDays(TODAY, 1))).toBe('Lower');
  });

  it('[GOAL-015] once it is skipped, by starting from the day after it, that day is next', () => {
    const skipped = startHere(eight(1), 3);
    expect(nextOn(skipped, TODAY)).toBe('Push');
    expect(nextOn(skipped, addDays(TODAY, 1))).toBe('Push');
  });

  it('[GOAL-015] a skipped day comes back when the 8 days are round', () => {
    expect(ahead(startHere(eight(1), 3), TODAY, 8)).toEqual(['push', 'pull', null, 'legs', null, 'upper', 'lower', null]);
  });

  it('[GOAL-015] a missed last day stays next over the end of the 8 days', () => {
    const p = eight(6);
    expect(nextOn(p, addDays(TODAY, 5))).toBe('Legs');
    expect(nextOn(afterSession(p, ROUTINES, 6, addDays(TODAY, 5)), addDays(TODAY, 7))).toBe('Upper');
  });
});
