import { goalOf, LOSING, type Person, rowOf, rowsOf, wantsV5, wordsOf } from './person';

/**
 * The goal on You. It leads with what the person wants to get better at in their main sport, "so weight is not the headline"
 * (docs/specs/avatar.md, section 12). Without that, it is what they are after, as goal setup calls it. The names are explained
 * in person.ts, and the month west of London is in goal-at-home.test.ts.
 */
const said = (over: Partial<Person>) => wordsOf(rowOf('goal', over));
const LOSS = /\b(cut|cutting|los(e|es|ing|s)|lighter|slim\w*)\b/i;
const A_WEIGHT = /\d\s*(lbs?|kgs?|pounds?|kilos?|kilograms?)\b/i;

describe('somebody who wants to climb V5 by April', () => {
  it('[AVA-001] reads V5 by April', () => {
    expect(rowOf('goal', wantsV5('2027-04-30')).title).toBe('V5 by April');
  });

  it('[AVA-001] and is losing weight too: still reads that, and nothing of a weight', () => {
    const both = wantsV5('2027-04-30', LOSING);
    expect(rowOf('goal', both).title).toBe('V5 by April');
    expect(said(both)).not.toMatch(A_WEIGHT);
  });
});

describe('somebody with a goal, and nothing said about a sport', () => {
  it.each([
    ['lose', LOSS],
    ['recomp', /\brecomp/i],
    ['maintain', /\b(maintain|hold|keep|stay)/i],
    ['maingain', /\bmaingain/i],
    ['gain', /\b(bulk|gain)/i],
  ] as const)('[AVA-001] reads what they are after: %s', (direction, words) => {
    expect(said({ goal: goalOf({ direction }) })).toMatch(words);
  });

  it('[AVA-001] never reads "dirty", which is only how one of them is stored', () => {
    expect(said({ goal: goalOf({ direction: 'dirty' }) })).not.toMatch(/dirty/i);
  });

  it.each([
    ['lb', /\b(kgs?|kilos?|kilograms?)\b/i],
    ['kg', /\b(lbs?|pounds?)\b/i],
  ])('[AVA-001] who uses %s reads no other unit', (unit, other) => {
    expect(said({ goal: LOSING, settings: { 'units.weight': unit } })).not.toMatch(other);
  });

  it('[AVA-001] who hides their weight reads none anywhere on the page, also not the one to land at', () => {
    const page = rowsOf({ goal: LOSING, settings: { 'weight.hide': true } });
    expect(page.map(wordsOf).filter((text) => A_WEIGHT.test(text))).toEqual([]);
  });
});

describe('somebody who is pregnant', () => {
  // Turning it on ends such a goal (SET-015). An older copy from another phone may still bring one.
  it('[AVA-001] is shown no loss and no weight, also when an older goal to lose is still there', () => {
    const words = said({ goal: LOSING, noLossTargets: true });
    expect(words).not.toMatch(LOSS);
    expect(words).not.toMatch(A_WEIGHT);
  });
});

describe('somebody without a goal', () => {
  it('[AVA-001] reads what the row is for, and no number', () => {
    expect(said({ goal: null })).toMatch(/\bgoal\b|\bafter\b/i);
    expect(said({ goal: null })).not.toMatch(/\d/);
  });
});
