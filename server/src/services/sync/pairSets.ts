import type { z } from 'zod';

import type { LiftSet, SetRecord } from '../../../../src/contracts/entities/training';

export type AnySet = z.infer<typeof LiftSet> | z.infer<typeof SetRecord>;

const sorted = (_: string, x: unknown) =>
  x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
    : x;
/** As text, so two are the same whatever order their fields came in. */
export const textOf = (x: unknown) => JSON.stringify(x, sorted);

/** What the person did in a set, without its id and its place. */
export function doneIn(set: AnySet): string {
  const { id: _id, sessionId: _s, exerciseKey: _e, order: _o, ...done } = set as z.infer<typeof SetRecord>;
  return textOf(done);
}

/** 0: nothing says these two are the same set. An unchanged one outweighs any number of corrected ones. */
function likeness(a: AnySet, b: AnySet, unchanged: boolean): number {
  if (unchanged) return 1000;
  const alike = (a.weightKg !== null && a.weightKg === b.weightKg ? 4 : 0) + (a.reps !== null && a.reps === b.reps ? 4 : 0);
  return alike && alike + ((a.kind ?? 'work') === (b.kind ?? 'work') ? 2 : 0);
}

/**
 * Which stored set each sent one is, by its place in `old`, or null for a new one. The last build says no ids, so this
 * is worked out: both lists are read in order, and the pairing that keeps the most sets unchanged wins, then the one
 * with the most alike. Of equals, the earliest. By place alone, taking out the second of three would turn the third
 * into the second.
 */
export function pairSets(old: readonly AnySet[], now: readonly AnySet[]): (number | null)[] {
  const [was, is] = [old.map(doneIn), now.map(doneIn)];
  const alike = old.map((a, i) => now.map((b, j) => likeness(a, b, was[i] === is[j])));
  // best[i][j]: how much is alike from the i-th old and the j-th new set on.
  const best = Array.from({ length: old.length + 1 }, () => new Array<number>(now.length + 1).fill(0));
  const paired = (i: number, j: number) => (alike[i]![j]! ? alike[i]![j]! + best[i + 1]![j + 1]! : 0);
  for (let i = old.length - 1; i >= 0; i--)
    for (let j = now.length - 1; j >= 0; j--) best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, paired(i, j));

  const pairs = now.map((): number | null => null);
  for (let i = 0, j = 0; i < old.length && j < now.length;) {
    if (alike[i]![j] && best[i]![j] === paired(i, j)) pairs[j++] = i++;
    else if (best[i]![j] === best[i + 1]![j]) i++;
    else j++;
  }
  return fillGaps(pairs, old.length);
}

/** Between two that are sure, as many are left in the new list as in the old: then each was corrected all through. */
function fillGaps(pairs: readonly (number | null)[], oldLength: number): (number | null)[] {
  const out = [...pairs];
  let [from, last] = [0, 0];
  for (let j = 0; j <= pairs.length; j++) {
    const at = j === pairs.length ? oldLength : pairs[j]!;
    if (at === null) continue;
    if (j - from === at - last) for (let n = 0; n < j - from; n++) out[from + n] = last + n;
    [from, last] = [j + 1, at + 1];
  }
  return out;
}
