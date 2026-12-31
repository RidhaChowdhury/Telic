import { DEFAULT_LIFTING as S, loads } from '@/domain/lifting';
import { type } from '@/ui/tokens';

import { dragged, GAP, placeOf, readoutFont, written } from './dial';

const bar = loads('barbell', S, 'lb');

describe('the weight dial', () => {
  it('finds a weight again, and stands between two for one that cannot be loaded', () => {
    for (const w of [45, 50, 205, 1500]) expect(bar[placeOf(bar, w)]).toBe(w);
    expect(placeOf(bar, 207.5)).toBe(placeOf(bar, 205) + 0.5);
    expect(placeOf(bar, null)).toBe(0);
    expect(placeOf(bar, 20)).toBe(0);
    expect(placeOf(bar, 9000)).toBe(bar.length - 1);
  });

  it('goes heavier to the left and lighter to the right, one weight for each gap', () => {
    const at = placeOf(bar, 205);
    expect(bar[dragged(bar, at, -2 * GAP)]).toBe(215);
    expect(bar[dragged(bar, at, 2 * GAP)]).toBe(195);
  });

  it('stops at the empty bar and at the most there is', () => {
    expect(bar[dragged(bar, placeOf(bar, 50), 5000)]).toBe(45);
    expect(bar[dragged(bar, placeOf(bar, 1490), -5000)]).toBe(1500);
  });

  it.each([
    ['barbell', 'lb', 25],
    ['cable', 'lb', 50],
    ['pull_up_bar', 'lb', 10],
    ['barbell', 'kg', 10],
    ['cable', 'kg', 20],
  ] as const)('writes round weights for a %s in %s', (equipment, unit, every) => {
    expect(written(loads(equipment, S, unit), 5, unit)).toBe(every);
  });
});

describe('the size of the number', () => {
  it('is the large one for a normal weight, and gives way before it is cut off', () => {
    expect(readoutFont('207.5', 390, 1)).toBe(type.readout);
    expect(readoutFont('1102.5', 375, 1)).toBe(type.largeTitle);
    expect(readoutFont('207.5', 390, 1.5)).toBe(type.largeTitle);
    expect(readoutFont('1102.5', 320, 3)).toBe(type.value);
  });
});
