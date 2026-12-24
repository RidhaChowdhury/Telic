import { size } from '@/ui/tokens';

import { edgeScroll, heldBy, landedLeft, landsAt, leftOf, markWidth, overTrash, slideOf, TABS_LEFT } from './bar';

const W = [62, 62, 126, 62];
const finger = (over: Partial<Parameters<typeof overTrash>[1]>) => ({ x: 33, y: 20, travel: -120, tileLeft: 0, ...over });

describe('the trash can', () => {
  it('sits where All is', () => {
    expect(TABS_LEFT).toBe(60);
  });

  it('takes a lift pushed onto it', () => {
    expect(overTrash(false, finger({}))).toBe(true);
    // Down to the edge of the screen is still over it.
    expect(overTrash(false, finger({ y: 80 }))).toBe(true);
  });

  it('does not take a lift sorted into the first place', () => {
    expect(overTrash(false, finger({ x: 60, tileLeft: TABS_LEFT }))).toBe(false);
    expect(overTrash(false, finger({ x: 60, tileLeft: TABS_LEFT - 8 }))).toBe(false);
  });

  it('does not take the first lift after a small nudge', () => {
    expect(overTrash(false, finger({ x: 64, tileLeft: 40, travel: -7 }))).toBe(false);
  });

  it('has some slack before it lets go again', () => {
    expect(overTrash(true, finger({ x: 70, tileLeft: 58 }))).toBe(true);
    expect(overTrash(false, finger({ x: 70 }))).toBe(false);
    expect(overTrash(true, finger({ x: 79 }))).toBe(false);
    expect(overTrash(true, finger({ y: -39 }))).toBe(true);
    expect(overTrash(true, finger({ y: -41 }))).toBe(false);
    expect(overTrash(false, finger({ y: -25 }))).toBe(false);
  });
});

describe('sorting', () => {
  it('lands past the middle of a neighbour', () => {
    expect(landsAt(0, 30, W)).toBe(0);
    expect(landsAt(0, 34, W)).toBe(1);
    expect(landsAt(0, 140, W)).toBe(2);
    expect(landsAt(3, -70, W)).toBe(2);
    expect(landsAt(3, -999, W)).toBe(0);
  });

  it('settles exactly in its new slot', () => {
    // The wide superset at 2 moves to the front; the first lift moves past it.
    expect(landedLeft(W, 2, 0)).toBe(0);
    expect(landedLeft(W, 0, 2)).toBe(leftOf([62, 126, 62, 62], 2));
    expect(landedLeft(W, 1, 1)).toBe(leftOf(W, 1));
  });

  it('neighbours make room for the whole held unit', () => {
    const hold = { from: 2, to: 0, over: false, part: 62 };
    expect([0, 1, 2, 3].map((u) => slideOf(u, hold, W))).toEqual([128, 128, 0, 0]);
    expect([0, 1, 2, 3].map((u) => slideOf(u, { ...hold, from: 0, to: 2 }, W))).toEqual([0, -64, -64, 0]);
  });

  it('over the trash the others close the gap one lift leaves', () => {
    expect([0, 1, 2, 3].map((u) => slideOf(u, { from: 1, to: 1, over: true, part: 62 }, W))).toEqual([0, 0, -64, -64]);
  });

  it('stays in the row, but can reach the trash from the first place', () => {
    expect(heldBy(-500, W, 0, 0)).toBe(-62);
    expect(heldBy(500, W, 3, 0)).toBe(6);
  });
});

describe('scrolling at the ends', () => {
  it('scrolls near an end once the lift has moved, and never over the trash', () => {
    expect(edgeScroll({ x: 380, travel: 60 }, 402, false)).toBe(5);
    expect(edgeScroll({ x: 84, travel: -200 }, 402, false)).toBe(-5);
    expect(edgeScroll({ x: 200, travel: 60 }, 402, false)).toBe(0);
    expect(edgeScroll({ x: 84, travel: 0 }, 402, false)).toBe(0);
    expect(edgeScroll({ x: 33, travel: -200 }, 402, true)).toBe(0);
  });
});

it('ten sets still fit one lift', () => {
  for (let n = 1; n <= 10; n++) expect(markWidth(n) * n + 3 * (n - 1)).toBeLessThanOrEqual(size.liftTab);
});
