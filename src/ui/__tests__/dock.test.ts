import { addLabel, dock, DOCK_RISE, isLargeText, tabLabel } from '../kit/dock';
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
