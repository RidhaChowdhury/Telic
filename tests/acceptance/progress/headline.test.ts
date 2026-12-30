import { progressPage } from '@/domain/trend';

import { aPerson, goalOf, lb, type Person, steady } from './person';

/**
 * The line under the title. Every weigh-in is the same here, so the trend is that weight however it is worked out. The plan is
 * a straight line that is at `planned` pounds today, 8 weeks after it began.
 */
const losing = (planned: number) => [
  { week: 0, weightKg: lb(planned + 8) },
  { week: 16, weightKg: lb(planned - 8) },
];
const gaining = (planned: number) => [
  { week: 0, weightKg: lb(planned - 4) },
  { week: 16, weightKg: lb(planned + 4) },
];
const headline = (weight: number, over: Partial<Person>) =>
  progressPage(aPerson({ measures: steady(lb(weight)), ...over })).headline;
const GAIN = goalOf({ direction: 'gain', landKg: { low: lb(181), high: lb(183) } });

const JUDGES = [
  /\b(bad|badly|worse|worst|better|best|good|great|poor|poorly|wrong|slow|slowly|slower|lazy|weak)\b/i,
  /\b(fail|failed|failing|failure|miss|missed|missing|slip|slipped|slipping|struggl\w*|disappoint\w*|cheat\w*|guilt\w*)\b/i,
  /\b(only|unfortunately|sadly|sorry|oops|should|must|need to|have to|try harder|too (much|little|slow|far)|off track|off course)\b/i,
  /\b(late|lagging|warning|careful|problem|worry|worrying)\b/i,
  /!/,
];

describe('behind the path', () => {
  it('[PROG-005] a cut that is 1.2 lb above its path is 1.2 lb behind', () => {
    expect(headline(170, { line: losing(168.8) })).toMatch(/(?<![\d.,-])1\.2 lb behind\b/);
  });

  it('[PROG-005] a gain that is 1.2 lb under its path is 1.2 lb behind', () => {
    expect(headline(170, { goal: GAIN, line: gaining(171.2) })).toMatch(/(?<![\d.,-])1\.2 lb behind\b/);
  });

  it('[PROG-005] on the other side of the path nobody is behind', () => {
    const cut = headline(170, { line: losing(171.2) });
    const gain = headline(170, { goal: GAIN, line: gaining(168.8) });
    for (const words of [cut, gain]) {
      expect(words).toMatch(/(?<![\d.,-])1\.2 lb\b/);
      expect(words).not.toMatch(/behind/i);
    }
  });

  it('[PROG-005] with 0.3 lb to the path, the person is on it', () => {
    const words = headline(170, { line: losing(169.7) });
    expect(words).toMatch(/\bon (the )?path\b/i);
    expect(words).not.toMatch(/behind/i);
  });

  it('[PROG-005] in kilograms, for somebody who uses them', () => {
    const line = [
      { week: 0, weightKg: 79.6 },
      { week: 16, weightKg: 71.6 },
    ];
    const words = progressPage(aPerson({ measures: steady(77), line, settings: { 'units.weight': 'kg' } })).headline;
    expect(words).toMatch(/(?<![\d.,-])1\.4 kg behind\b/);
    expect(words).not.toMatch(/\blb\b/);
  });

  it.each([1.2, 4.6, 27.3])('[PROG-005] no word judges at %s lb behind', (behind) => {
    for (const words of [
      headline(170, { line: losing(170 - behind) }),
      headline(170, { goal: GAIN, line: gaining(170 + behind) }),
    ]) {
      expect(words).toContain(`${behind} lb behind`);
      expect(JUDGES.filter((judging) => judging.test(words))).toEqual([]);
    }
  });

  it('[PROG-005] the words do not get stronger as the distance grows', () => {
    const wordsAt = (behind: number) => headline(170, { line: losing(170 - behind) }).replace(`${behind} lb`, 'N lb');
    expect(wordsAt(1.2)).toContain('N lb behind');
    expect([4.6, 27.3].map(wordsAt)).toEqual([wordsAt(1.2), wordsAt(1.2)]);
  });
});
