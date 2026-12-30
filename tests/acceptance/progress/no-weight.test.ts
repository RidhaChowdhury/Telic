import { progressPage } from '@/domain/trend';

import { aPerson, day, goalOf, lb, newPerson, type Person, steady, texts, TODAY, weighed } from './person';

/** The screens themselves are proven in .maestro/accept/progress.yml and progress-no-weight.yml. */
const WAIST = [weighed(day(3), 84, '07:20', { kind: 'waist' }), weighed(TODAY, 82, '07:20', { kind: 'waist' })];
const COMPARES = /\b(behind|ahead|on (the )?path)\b/i;
const NOT_A_VALUE = /NaN|null|undefined|Infinity/;

describe('somebody who was never weighed', () => {
  it.each<[string, Partial<Person>]>([
    ['with a goal', {}],
    ['without a goal', { goal: null, line: null }],
    ['who only measured a waist', { measures: WAIST }],
  ])('[PROG-003] is offered Weigh in, %s', (_, over) => {
    expect(progressPage(aPerson({ measures: [], ...over })).weighIn).toBe(true);
  });

  it('[PROG-003] sees the same other rows, with the same numbers, as with weigh-ins', () => {
    const { rows } = progressPage(aPerson());
    expect(rows.length).toBeGreaterThan(5);
    expect(progressPage(aPerson({ measures: [] })).rows).toEqual(rows);
  });

  it('[PROG-003] is not told where they are on the path, and sees no weight that is not theirs', () => {
    const { headline, chart } = progressPage(aPerson({ measures: [] }));
    expect(headline).not.toMatch(COMPARES);
    expect(chart.trend.flat()).toEqual([]);
    expect(`${headline} ${chart.says}`).not.toMatch(/(?<![\d.])0(\.0)? (lb|pounds)/);
  });

  it('[PROG-003] on the first day nothing that is not known is shown as a number', () => {
    const page = progressPage(newPerson());
    expect(page.weighIn).toBe(true);
    const known = page.rows.filter((row) => row.id !== 'check-in');
    expect(known.map((row) => row.id)).toEqual(expect.arrayContaining(['recovery', 'sleep', 'food']));
    expect(known.filter((row) => /\d/.test(row.now))).toEqual([]);
    expect(texts(page).filter((text) => NOT_A_VALUE.test(text))).toEqual([]);
  });
});

describe('the line of the plan', () => {
  it('[PROG-006] is drawn, with its target, for somebody who is losing weight', () => {
    const { path, target } = progressPage(aPerson()).chart;
    expect(path).not.toBeNull();
    expect(target).not.toBeNull();
  });

  // Nobody here has a goal in a sport either. sports.md, section 4, draws that one as a path of its own, which no test decides.
  it.each<[string, Partial<Person>]>([
    ['no goal', { goal: null, line: null }],
    ['no goal, and no weigh-in', { goal: null, line: null, measures: [] }],
    ['a goal without a weight', { goal: goalOf({ direction: 'maintain', landKg: null, pace: null }), line: null }],
    ['a goal to lose from before a pregnancy', { noLossTargets: true }],
  ])('[PROG-006] is not drawn, spoken or read out with %s', (_, over) => {
    const { chart, headline } = progressPage(aPerson(over));
    expect(chart.path).toBeNull();
    expect(chart.target).toBeNull();
    expect(chart.says).not.toMatch(/\b(path|goal)\b/i);
    expect(headline).not.toMatch(COMPARES);
  });

  it('[PROG-006] is not needed to see the weight: without a goal it is still on the page', () => {
    const page = progressPage(aPerson({ goal: null, line: null, measures: steady(lb(170.4)) }));
    expect(texts(page).filter((text) => /(?<![\d.])170\.4 (lb|pounds)/.test(text))).not.toEqual([]);
  });
});
