import type { z } from 'zod';

import type { SessionRecord, SetRecord, WorkoutSession } from '../../../../src/contracts/entities/training';
import { setId } from '../../../../src/contracts/sessionParts';

import { doneIn, pairSets } from './pairSets';

export type WholeWorkout = z.infer<typeof WorkoutSession>;
export type Session = z.infer<typeof SessionRecord>;
export type OneSet = z.infer<typeof SetRecord>;
type SentLift = WholeWorkout['exercises'][number];
type Lift = Session['exercises'][number];

/** The longest id a record may have (RecordId in src/contracts/common.ts). */
const MAX_ID = 160;

/** The lifts of a stored session. Null for one that migration 0006 left as it was, because it did not look like a workout. */
export function liftsOf(session: unknown): readonly Lift[] | null {
  const lifts = (session as Session | null)?.exercises;
  return Array.isArray(lifts) && lifts.every((l) => typeof l?.key === 'string' && !('sets' in l)) ? lifts : null;
}

interface KnownLift {
  readonly lift: Lift;
  readonly sets: readonly OneSet[];
}

const planKey = (lift: SentLift | Lift) => lift.plan?.key ?? null;
const sameSets = (o: KnownLift, e: SentLift) =>
  o.sets.length === e.sets.length && o.sets.every((s, i) => doneIn(s) === doneIn(e.sets[i]!));

/** When a lift that was sent is one the server has, the surest sign first. Only lifts with the same plan are compared. */
const SIGNS: readonly ((o: KnownLift, e: SentLift) => boolean)[] = [
  (o, e) => o.lift.name === e.name && sameSets(o, e),
  (o, e) => o.lift.name === e.name,
  // Its name was corrected.
  (o, e) => e.sets.length > 0 && sameSets(o, e),
  // Without a plan, another name and other sets make it another lift.
  (_, e) => planKey(e) !== null,
];

/**
 * The key of each lift: the one it has, or a new one. It keeps that when it moves, and nobody else gets it. A lift that
 * was typed in by name has no plan, so when the workout is new its place is its key. Later that place may have been
 * another's, so then it gets a random one. An import can hold one lift twice, and each needs a key of its own.
 */
function keysOf(sent: readonly SentLift[], known: readonly KnownLift[], isNew: boolean, random: () => string): string[] {
  const left = new Set(known);
  const keys = sent.map((): string | null => null);
  for (const fits of SIGNS)
    sent.forEach((e, i) => {
      const found = keys[i] === null && [...left].find((o) => planKey(o.lift) === planKey(e) && fits(o, e));
      if (!found) return;
      keys[i] = found.lift.key;
      left.delete(found);
    });
  const taken = new Set([...known.map((o) => o.lift.key), ...keys]);
  return sent.map((e, i) => {
    if (keys[i] !== null) return keys[i]!;
    const name = planKey(e) ?? (isNew ? `x${i}` : `x${random().slice(0, 8)}`);
    let key = name;
    for (let n = 2; taken.has(key); n++) key = `${name}~${n}`;
    taken.add(key);
    return key;
  });
}

export interface Before {
  /** As stored. Null when the server never had this workout, or no longer has it. */
  readonly session: unknown;
  /** The sets it has now. */
  readonly sets: readonly OneSet[];
  /** The server never heard of this workout. */
  readonly isNew: boolean;
  /** Whose set an id is or was: null when nobody ever had it. A deleted one is '' because only its id is left. */
  readonly ownerOf: (setId: string) => string | null;
  readonly random: () => string;
}

/**
 * Takes a workout from the last build apart, into the session and its sets, with the ids that they already have. That
 * build knows no ids, so they are worked out from what is in it. `order` is only the place, and follows what was sent.
 */
export function splitWhole(sessionId: string, whole: WholeWorkout, before: Before): { session: Session; sets: OneSet[] } {
  const known = (liftsOf(before.session) ?? []).map((lift) => ({
    lift,
    sets: before.sets.filter((s) => s.exerciseKey === lift.key),
  }));
  const keys = keysOf(whole.exercises, known, before.isNew, before.random);
  const given = new Set<string>();
  const isFree = (id: string) => !given.has(id) && before.ownerOf(id) === null;
  const newId = (key: string) => {
    for (let n = 0; ; n++) {
      const id = setId(sessionId, key, n);
      if (id.length > MAX_ID) return before.random();
      if (isFree(id)) return id;
    }
  };
  /** An id that came along counts, unless it is a copy: of another set here, or of one in another workout. */
  const ownId = (id: string | undefined) => {
    if (id === undefined || given.has(id)) return null;
    const owner = before.ownerOf(id);
    return owner === null || owner === '' || owner === sessionId ? id : null;
  };

  const sets: OneSet[] = [];
  const exercises = whole.exercises.map(({ sets: sent, ...lift }, i) => {
    const key = keys[i]!;
    const ids = sent.map((s) => {
      const id = ownId(s.id);
      if (id) given.add(id);
      return id;
    });
    const open = sent.flatMap((_, n) => (ids[n] === null ? [n] : []));
    const left = before.sets.filter((s) => s.exerciseKey === key && !given.has(s.id));
    const pairs = pairSets(
      left,
      open.map((n) => sent[n]!),
    );
    pairs.forEach((old, n) => {
      const id = old === null ? null : left[old]!.id;
      ids[open[n]!] = id;
      if (id) given.add(id);
    });
    sent.forEach((set, order) => {
      const id = ids[order] ?? newId(key);
      given.add(id);
      sets.push({ ...set, id, sessionId, exerciseKey: key, order });
    });
    return { key, ...lift };
  });
  return { session: { ...whole, exercises }, sets };
}
