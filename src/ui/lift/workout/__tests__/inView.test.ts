import { scrollFor } from '../inView';

const W1 = { top: 124, bottom: 168 };

describe('scrollFor', () => {
  it('comes back to the top once the keyboard has gone, so the name of the lift shows', () => {
    // As on the simulator: 111 points while the keyboard closes, 345 after.
    const pushed = scrollFor({ y: 0, height: 111, ...W1, moved: false });
    expect(pushed).toBe(57);
    expect(scrollFor({ y: pushed!, height: 345, ...W1, moved: false })).toBe(0);
  });

  it('stays at the top when the set is in view', () => {
    expect(scrollFor({ y: 0, height: 345, ...W1, moved: false })).toBeNull();
  });

  it('goes just far enough for a set below the panel', () => {
    expect(scrollFor({ y: 0, height: 345, top: 400, bottom: 444, moved: false })).toBe(99);
  });

  it('leaves a page the finger moved where it is, while the set is in view', () => {
    expect(scrollFor({ y: 60, height: 345, ...W1, moved: true })).toBeNull();
  });

  it('brings the set back to a page the finger moved past it', () => {
    expect(scrollFor({ y: 200, height: 345, ...W1, moved: true })).toBe(124);
    expect(scrollFor({ y: 0, height: 100, ...W1, moved: true })).toBe(68);
  });

  it('waits until the page has been measured', () => {
    expect(scrollFor({ y: 0, height: 0, ...W1, moved: false })).toBeNull();
  });
});
