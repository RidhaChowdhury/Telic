import {
  addLabel,
  addTouchAfter,
  dock,
  DOCK_RISE,
  insideAdd,
  isLargeText,
  NO_TOUCH,
  tabLabel,
  type AddTouchEvent,
} from '../kit/dock';
import { TEXT } from '../kit/text';
import { size, type } from '../tokens';

/** docs/specs/addbutton.md, "Exact values" and "States". Points from the top edge of the bar's line. */
describe('the + in the tab bar', () => {
  it('is a 48 point disc level with the tab icons, 8 over the line and 9 over the bar’s bottom', () => {
    const d = dock();
    expect(d.disc).toBe(48);
    expect(size.tabIconMiddle - d.disc / 2).toBe(-8);
    expect(size.tabBar - (size.tabIconMiddle + d.disc / 2)).toBe(9);
    expect([d.plus, d.plusStroke]).toEqual([16, 2.25]);
  });

  it('has a 3 point collar, and a ring 57 across when something is running', () => {
    const d = dock();
    expect(d.collarAcross).toBe(54);
    expect(d.ringAcross).toBe(57);
  });

  it('is touched in 64 by 61 points, from 12 over the bar to its bottom edge', () => {
    const d = dock();
    expect([size.addTargetWidth, size.addTargetHeight]).toEqual([64, 61]);
    expect(d.targetTop).toBe(-12);
    expect(d.targetTop + size.addTargetHeight).toBe(size.tabBar);
  });

  it('grows to 52 with an 18 point plus from the first accessibility text size, and not before', () => {
    // React Native's multiples for the iPhone's sizes: 1.353 is the largest ordinary one, 1.786 the first for accessibility.
    expect(isLargeText(1)).toBe(false);
    expect(isLargeText(1.353)).toBe(false);
    expect(isLargeText(1.786)).toBe(true);
    const d = dock({ largeText: true });
    expect([d.disc, d.plus, d.plusStroke, d.collar]).toEqual([52, 18, 2.5, 3]);
  });

  it('has a 4 point collar with more contrast, and the same disc', () => {
    const d = dock({ moreContrast: true });
    expect([d.disc, d.collar, d.collarAcross]).toEqual([48, 4, 56]);
  });

  it('has its focus ring 2 points outside the collar', () => {
    const d = dock();
    expect((d.focusAcross - d.collarAcross) / 2 - size.addFocusRing).toBe(2);
  });

  it('keeps every part inside the strip the bar owns, at its largest too', () => {
    for (const largeText of [false, true])
      for (const moreContrast of [false, true]) {
        const d = dock({ largeText, moreContrast });
        expect(d.rise).toBeLessThanOrEqual(DOCK_RISE);
        expect(-d.targetTop).toBeLessThanOrEqual(DOCK_RISE);
        // Nothing reaches under the bar, where the iPhone's home bar is.
        expect(size.tabIconMiddle + d.focusAcross / 2).toBeLessThanOrEqual(size.tabBar + 1);
      }
  });

  it('says Log, and what is running', () => {
    expect(addLabel(null)).toBe('Log');
    expect(addLabel('workout')).toBe('Log. Workout running');
    expect(addLabel('session')).toBe('Log. Session running');
  });
});

describe('the tab bar', () => {
  it('is 49 points with icons of 20 and names of 10 on 13 that fit under them', () => {
    expect(size.tabBar).toBe(49);
    expect(size.iconTab).toBe(20);
    expect([type.tabLabel.fontSize, type.tabLabel.lineHeight]).toEqual([10, 13]);
    expect(size.tabLabelTop).toBeGreaterThanOrEqual(size.tabIconMiddle + size.iconTab / 2);
    expect(size.tabLabelTop + type.tabLabel.lineHeight).toBeLessThanOrEqual(size.tabBar);
  });

  // The workout screen's bar of lifts asks for the text style `tabLabel`. It went to 10 with the tab bar once.
  it('is the only place with text under 12', () => {
    const small = Object.entries(TEXT)
      .filter(([, style]) => style.fontSize < 12)
      .map(([name]) => name);
    expect(small).toEqual(['tabName']);
    expect([TEXT.tabLabel.fontSize, TEXT.tabLabel.lineHeight]).toEqual([12, '14px']);
  });

  it('names a tab the way VoiceOver reads a system tab bar', () => {
    expect(tabLabel('Progress', 1, 4)).toBe('Progress, tab, 2 of 4');
  });
});

describe('type', () => {
  it('gives large figures a line of 1.05 times their size, or iOS cuts off their tops', () => {
    for (const [name, role] of Object.entries(type))
      if (role.fontSize >= 40) expect([name, role.lineHeight / role.fontSize >= 1.05]).toEqual([name, true]);
  });
});

describe('a touch on the +', () => {
  const start: AddTouchEvent = { type: 'start' };
  const over: AddTouchEvent = { type: 'over' };
  const out = (inside: boolean | null): AddTouchEvent => ({ type: 'out', inside });
  const after = (...events: AddTouchEvent[]) => events.reduce(addTouchAfter, NO_TOUCH);
  const tap = [start, out(true), over];

  it('presses when the finger lifts inside', () => {
    expect(after(start, out(true)).slidOff).toBe(false);
  });

  it('does not press once the finger slid off, also when it comes back', () => {
    expect(after(start, out(false)).slidOff).toBe(true);
    expect(after(start, out(false), out(true)).slidOff).toBe(true);
  });

  it('is a new touch after the finger is up', () => {
    expect(after(start, out(false), over, start).slidOff).toBe(false);
  });

  // React Native holds the news that the press is out back until 130 ms after it began. After a quick flick it
  // comes when the finger is already up, and the next tap on the + did nothing.
  it('does not hold a quick flick off against the next tap', () => {
    const flicked = after(start, over, out(false));
    expect(flicked.slidOff).toBe(false);
    expect(after(start, over, out(false), ...tap.slice(0, 2)).slidOff).toBe(false);
    expect(after(start, over, out(false), ...tap, ...tap.slice(0, 2)).slidOff).toBe(false);
  });

  it('never counts a key or VoiceOver, which have no place, as a slide off', () => {
    expect(after(out(null)).slidOff).toBe(false);
    expect(after(start, out(null)).slidOff).toBe(false);
  });

  it('knows its area, which goes on under the bar', () => {
    expect(insideAdd(0, 0, 0)).toBe(true);
    expect(insideAdd(size.addTargetWidth, size.addTargetHeight, 0)).toBe(true);
    expect(insideAdd(size.addTargetWidth + 1, 10, 0)).toBe(false);
    expect(insideAdd(10, -1, 0)).toBe(false);
    expect(insideAdd(10, size.addTargetHeight + 20, 0)).toBe(false);
    expect(insideAdd(10, size.addTargetHeight + 20, 34)).toBe(true);
    expect(insideAdd(undefined, undefined, 34)).toBeNull();
    expect(insideAdd(Number.NaN, 3, 34)).toBeNull();
  });
});
