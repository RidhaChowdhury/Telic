import { dropIndex } from '@/domain/lifting/routineEdit';
import { size, space } from '@/ui/tokens';

/**
 * Where things are while a lift is held in the bar at the bottom of a workout.
 * Points are measured from the bar's top left corner. Pure, so the rules for
 * sorting and for the trash can have tests.
 */
export const BAR = {
  /** Room around the buttons. */
  padTop: space.bar,
  padSide: space.s,
  /** Between two lifts, and between All and the first lift. */
  gap: space.hair,
  /** How long to hold before a lift comes up, and how far it comes up. */
  holdMs: 300,
  raise: 10,
  raisedScale: 1.06,
  /** Over the trash can: the lift floats above it, small. */
  trashRaise: 53,
  trashScale: 0.68,
  dropScale: 0.24,
  /** The can and its fade. */
  canScale: 1.1,
  fadeMs: 150,
  slideMs: 160,
  dropMs: 170,
} as const;

/** Left edge of the first lift. */
export const TABS_LEFT = BAR.padSide + size.allLifts + BAR.gap;

/** Middle of the trash can. */
export const TRASH_MIDDLE = BAR.padSide + size.allLifts / 2;

/** The finger enters the trash close to it, and leaves it a little further away, so it never flickers at the edge. */
const ENTER = { right: 66, above: 24, tileLeft: TABS_LEFT - 12, travel: 8 };
const LEAVE = { right: 78, above: 40 };

export interface Finger {
  readonly x: number;
  readonly y: number;
  /** How far it moved sideways since the lift was picked up. */
  readonly travel: number;
  /** Left edge of the held lift. Sorting into the first place must not reach the trash. */
  readonly tileLeft: number;
}

/** Whether letting go now removes the lift. `was` is the answer a moment ago. */
export const overTrash = (was: boolean, f: Finger): boolean =>
  was
    ? f.x <= LEAVE.right && f.y >= -LEAVE.above
    : f.x <= ENTER.right && f.y >= -ENTER.above && f.tileLeft <= ENTER.tileLeft && f.travel <= -ENTER.travel;

/** Left edge of every unit in the scrolling row. */
export const leftOf = (widths: readonly number[], unit: number): number =>
  widths.slice(0, unit).reduce((a, w) => a + w + BAR.gap, 0);

/** Keeps the held unit inside the row, with a little give at both ends. */
export function heldBy(dx: number, widths: readonly number[], from: number, scroll: number): number {
  const at = leftOf(widths, from);
  const row = leftOf(widths, widths.length) - BAR.gap;
  return Math.max(scroll - at - TABS_LEFT - BAR.gap, Math.min(row - at - widths[from]! + BAR.padTop, dx));
}

/** The place a held unit would land in. */
export const landsAt = (from: number, dx: number, widths: readonly number[]): number =>
  dropIndex(
    from,
    dx,
    widths.map((w) => w + BAR.gap),
  );

/** Left edge of the held unit once it has landed at `to`. */
export function landedLeft(widths: readonly number[], from: number, to: number): number {
  if (to <= from) return leftOf(widths, to);
  return leftOf(widths, to + 1) - BAR.gap - widths[from]!;
}

/** How far a unit slides to make room, or to close the gap while the held lift is over the trash. */
export function slideOf(
  unit: number,
  hold: { from: number; to: number; over: boolean; part: number },
  widths: readonly number[],
): number {
  if (unit === hold.from) return 0;
  if (hold.over) return unit > hold.from ? -hold.part - BAR.gap : 0;
  const room = widths[hold.from]! + BAR.gap;
  if (unit > hold.from && unit <= hold.to) return -room;
  if (unit < hold.from && unit >= hold.to) return room;
  return 0;
}

const EDGE = { left: 40, right: 26, step: 5 };

/** Points to scroll per frame with the finger near an end of the row. Nothing before it has moved, or over the trash. */
export function edgeScroll(f: Pick<Finger, 'x' | 'travel'>, barWidth: number, over: boolean): number {
  if (over || Math.abs(f.travel) <= ENTER.travel) return 0;
  if (f.x > barWidth - BAR.padSide - EDGE.right) return EDGE.step;
  if (f.x < TABS_LEFT + EDGE.left) return -EDGE.step;
  return 0;
}

/** Width of one set's mark, so any number of sets fits the tab. */
export const markWidth = (sets: number): number =>
  Math.max(2, Math.min(10, (size.liftTab - 2 * space.xs - space.mark * (sets - 1)) / Math.max(1, sets)));
