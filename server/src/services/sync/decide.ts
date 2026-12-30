import type { ConsentKind } from '../../../../src/contracts/consent';
import { readSyncId, type Kind } from '../../../../src/contracts/records';
import { clampEdit, judge } from '../../../../src/contracts/sync';

import type { Asked, Refused } from './check';
import type { Draft, Held } from './draft';
import { textOf } from './pairSets';
import { splitWhole, type OneSet, type WholeWorkout } from './workout';

export interface Decided {
  readonly accepted: readonly string[];
  readonly versions: Readonly<Record<string, number>>;
  readonly stale: readonly { id: string; version: number; editedAt: string; deleted: boolean; body: unknown }[];
  readonly refused: readonly Refused[];
  /** The yeses this rests on. They must still stand when it is stored. */
  readonly needs: ReadonlySet<ConsentKind>;
}

/**
 * Decides every change, and lays what is taken over the draft. Workouts go first, because what happens to a set depends
 * on whether its workout is there, and a phone may send the two in any order.
 */
export function decide(
  asked: readonly Asked[],
  draft: Draft,
  yes: ReadonlySet<string>,
  now: string,
  random: () => string,
): Decided {
  const accepted: string[] = [];
  const versions: Record<string, number> = {};
  const stale: Decided['stale'][number][] = [];
  const refused: Refused[] = [];
  const needs = new Set<ConsentKind>();
  const handBack = ({ id, version, editedAt, body }: Held) => stale.push({ id, version, editedAt, deleted: body === null, body });

  for (const { change, kind, whole, needs: own } of workoutsFirst(asked)) {
    const { id, deleted } = change;
    // Taking something away needs no yes.
    if (!deleted) {
      const missing = [...own].find(([consent]) => !yes.has(consent));
      if (missing) {
        refused.push({ id, reason: 'no_consent', field: missing[1] });
        continue;
      }
      for (const consent of own.keys()) needs.add(consent);
    }
    const stored = draft.get(id);
    const removedAt = kind === 'set' && !deleted ? workoutRemovedAt(draft, change.body as OneSet) : null;
    if (removedAt !== null) {
      handBack(stored?.body === null ? stored : draft.put({ id, kind, editedAt: removedAt, body: null }));
      continue;
    }
    if (deleted && !stored) {
      // The server may have had it, until a no. There is a yes again, so another phone may still send its copy. And of a
      // workout it never had, the sets may still come. Anything else is gone already, and nothing is noted about it.
      const mayComeBack = (change.baseVersion ?? 0) > 0 || draft.forgot(kind) || kind === 'session';
      if (mayComeBack && [...own.keys()].every((consent) => yes.has(consent))) {
        for (const consent of own.keys()) needs.add(consent);
        draft.put({ id, kind, editedAt: clampEdit(change.editedAt, now), body: null });
      }
    } else if (whole !== undefined) layWorkout(draft, id, whole, now, random);
    else {
      const verdict = judge(change, stored, now);
      if (!verdict.take && verdict.why === 'stale' && stored) {
        handBack(stored);
        continue;
      }
      if (verdict.take) draft.put({ id, kind, editedAt: verdict.editedAt, body: deleted ? null : change.body });
    }
    // A removal that is sent twice may find the workout back, and then says nothing about its sets.
    if (kind === 'session' && deleted && !draft.get(id)?.body)
      emptySets(draft, id, draft.get(id)?.editedAt ?? clampEdit(change.editedAt, now));
    accepted.push(id);
    const held = draft.get(id);
    if (held) versions[id] = held.version;
  }
  return { accepted, versions, stale, refused, needs };
}

const workoutsFirst = (asked: readonly Asked[]) => [
  ...asked.filter((a) => a.kind === 'session'),
  ...asked.filter((a) => a.kind !== 'session'),
];

/** Null while the workout of this set is there, or was never sent. */
function workoutRemovedAt(draft: Draft, { sessionId }: OneSet): string | null {
  const session = draft.get(`session:${sessionId}`);
  return session && session.body === null ? session.editedAt : null;
}

/**
 * A removed workout takes its sets with it, whenever they were edited and whether they come before or after. Only its
 * ids are left. They carry the time of the removal, so a set can be sent again once the workout itself is back.
 */
function emptySets(draft: Draft, sessionId: string, editedAt: string) {
  for (const { id } of draft.setsOf(readSyncId(sessionId)!.id)) draft.put({ id: `set:${id}`, kind: 'set', editedAt, body: null });
}

/** A whole workout says what it is now, set by set, and counts as edited when it arrives. Only what differs is written. */
function layWorkout(draft: Draft, id: string, whole: WholeWorkout | null, now: string, random: () => string) {
  const sessionId = readSyncId(id)!.id;
  const had = draft.setsOf(sessionId);
  const put = (rowId: string, kind: Kind, body: unknown) => {
    const was = draft.get(rowId);
    if (was ? textOf(was.body) === textOf(body) : body === null) return;
    const verdict = judge({}, was, now);
    if (verdict.take) draft.put({ id: rowId, kind, editedAt: verdict.editedAt, body });
  };
  if (whole === null) return put(id, 'session', null);
  const session = draft.get(id);
  const { session: head, sets } = splitWhole(sessionId, whole, {
    session: session?.body ?? null,
    sets: had,
    isNew: !session && had.length === 0,
    ownerOf: (setId) => ownerOf(draft.get(`set:${setId}`)),
    random,
  });
  put(id, 'session', head);
  for (const set of sets) put(`set:${set.id}`, 'set', set);
  const left = new Set(sets.map((s) => s.id));
  // It sent these before, or a newer build added them. The server cannot tell which.
  for (const set of had) if (!left.has(set.id)) put(`set:${set.id}`, 'set', null);
}

const ownerOf = (row: Held | null) => row && ((row.body as OneSet | null)?.sessionId ?? '');
