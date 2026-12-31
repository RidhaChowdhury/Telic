import { size } from '../tokens';

/**
 * Where the + (Dock) and its parts go, in points from the top edge of the tab bar. docs/specs/addbutton.md has the numbers.
 * Kept apart from the drawing so the numbers can be tested without a phone.
 */

/** The iPhone's first accessibility text size is 1.79 times the usual one, and its largest ordinary size 1.35. */
export const LARGE_TEXT_FROM = 1.5;

/** True from the first accessibility text size up. */
export const isLargeText = (fontScale: number) => fontScale >= LARGE_TEXT_FROM;

/** What runs, as the + names it. A workout is lifting, a session any other sport (docs/DESIGN_SYSTEM.md, section 10). */
export type Running = 'workout' | 'session' | null;

export type Dock = {
  disc: number;
  collar: number;
  /** The paper round the disc, and with something running the ink ring outside it. */
  collarAcross: number;
  ringAcross: number;
  focusAcross: number;
  plus: number;
  plusStroke: number;
  /** The top of the touch area. Negative: it starts above the bar. */
  targetTop: number;
  /** How far the tallest part stands above the bar. */
  rise: number;
};

export function dock({ largeText = false, moreContrast = false }: { largeText?: boolean; moreContrast?: boolean } = {}): Dock {
  const disc = largeText ? size.addDiscLarge : size.addDisc;
  const collar = moreContrast ? size.addCollarContrast : size.addCollar;
  const collarAcross = disc + 2 * collar;
  const ringAcross = collarAcross + 2 * size.addRing;
  // The focus ring is 2 points outside the collar.
  const focusAcross = collarAcross + 4 * size.addFocusRing;
  return {
    disc,
    collar,
    collarAcross,
    ringAcross,
    focusAcross,
    plus: largeText ? size.addPlusLarge : size.addPlus,
    plusStroke: largeText ? size.addPlusStrokeLarge : size.addPlusStroke,
    targetTop: size.tabBar - size.addTargetHeight,
    rise: focusAcross / 2 - size.tabIconMiddle,
  };
}

/** The strip over the bar that belongs to it, so the + is drawn and touched there. As tall as the largest + needs. */
export const DOCK_RISE = Math.ceil(dock({ largeText: true, moreContrast: true }).rise);

/** What VoiceOver says on the +. */
export const addLabel = (running: Running) =>
  running === 'workout' ? 'Log. Workout running' : running === 'session' ? 'Log. Session running' : 'Log';

/** How VoiceOver names a tab: iOS adds no place by itself to a bar the app draws. */
export const tabLabel = (name: string, index: number, count: number) => `${name}, tab, ${index + 1} of ${count}`;

/**
 * One touch on the +, as far as a slide off matters. React Native tells that the press is out up to 130 ms late, so it
 * can arrive after the finger is up. Then it is about a touch that is over, and must not count against the next one.
 */
export type AddTouch = { readonly down: boolean; readonly slidOff: boolean };
export const NO_TOUCH: AddTouch = { down: false, slidOff: false };

export type AddTouchEvent =
  /** The finger lands. */
  | { readonly type: 'start' }
  /** The press is out: a lift or a slide off. `inside` is null when there is no place, as with a key or VoiceOver. */
  | { readonly type: 'out'; readonly inside: boolean | null }
  /** The finger is up, and the press has been told. */
  | { readonly type: 'over' };

export function addTouchAfter(touch: AddTouch, event: AddTouchEvent): AddTouch {
  if (event.type === 'start') return { down: true, slidOff: false };
  if (event.type === 'over') return NO_TOUCH;
  // Only a finger that is still down can come back and press again. That is the one press to refuse.
  return touch.down && event.inside === false ? { down: true, slidOff: true } : touch;
}

/** Is a place inside the touch area of the +? Null when it is no place. The area goes on under the bar. */
export function insideAdd(x: unknown, y: unknown, bottomInset: number): boolean | null {
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return x >= 0 && x <= size.addTargetWidth && y >= 0 && y <= size.addTargetHeight + bottomInset;
}
