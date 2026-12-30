/**
 * Where to scroll so the set to do is in view, or null to stay.
 *
 * The page goes no further than it has to. Until a finger has moved it, it also
 * comes back once there is room again: a lift picked from search first gets the
 * little room the closing keyboard leaves, and its name must not stay hidden.
 */
export function scrollFor({
  y,
  height,
  top,
  bottom,
  moved,
}: {
  y: number;
  height: number;
  top: number;
  bottom: number;
  /** A finger scrolled this page. */ moved: boolean;
}): number | null {
  if (height <= 0) return null;
  const least = Math.max(0, bottom - height);
  const to = moved ? (bottom > y + height ? least : top < y ? top : y) : least;
  return Math.abs(to - y) < 1 ? null : to;
}
