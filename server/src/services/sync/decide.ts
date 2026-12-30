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

/** Decides every change in the order it was sent, and lays what is taken over the draft. */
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

  for (const { change, kind, whole, needs: own } of asked) {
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
    let again = false;
    if (whole !== undefined) layWorkout(draft, id, whole, now, random);
    else if (stored || !deleted) {
      const verdict = judge(change, stored, now);
      if (!verdict.take && verdict.why === 'stale' && stored) {
        const { version, editedAt, body } = stored;
        stale.push({ id, version, editedAt, deleted: body === null, body });
        continue;
      }
      again = !verdict.take;
      const removedAt = verdict.take && !deleted && kind === 'set' ? workoutRemovedAt(draft, change.body as OneSet) : null;
      if (verdict.take && removedAt !== null && removedAt >= verdict.editedAt) {
        // Its workout was removed after this edit, on a phone that did not know the set. The answer says it is gone too.
        const gone = { id, version: verdict.version, editedAt: removedAt, body: null };
        draft.put({ ...gone, kind });
        stale.push({ ...gone, deleted: true });
        continue;
      }
      if (verdict.take)
        draft.put({ id, kind, version: verdict.version, editedAt: verdict.editedAt, body: deleted ? null : change.body });
    }
    // Also with a newer build, which may not name the sets, or not have them all. Sent twice, it says nothing about a
    // set that was edited since.
    if (kind === 'session' && deleted && !again) emptySets(draft, id, clampEdit(change.editedAt, now));
    // Something the server never had is gone already, and it notes nothing about it.
    accepted.push(id);
    const held = draft.get(id);
    if (held) versions[id] = held.version;
  }
  return { accepted, versions, stale, refused, needs };
}

/** Null while the workout of this set is there, or was never sent. */
function workoutRemovedAt(draft: Draft, { sessionId }: OneSet): string | null {
  const session = draft.get(`session:${sessionId}`);
  return session && session.body === null ? session.editedAt : null;
}

/** A removed workout leaves nothing of itself behind but ids, so its sets go with it, whenever they were edited. */
function emptySets(draft: Draft, sessionId: string, at: string) {
  for (const { id } of draft.setsOf(readSyncId(sessionId)!.id)) {
    const was = draft.get(`set:${id}`)!;
    const editedAt = at > was.editedAt ? at : was.editedAt;
    draft.put({ id: was.id, kind: 'set', version: was.version + 1, editedAt, body: null });
  }
}

/** A whole workout says what it is now, set by set, and counts as edited when it arrives. Only what differs is written. */
function layWorkout(draft: Draft, id: string, whole: WholeWorkout | null, now: string, random: () => string) {
  const sessionId = readSyncId(id)!.id;
  const had = draft.setsOf(sessionId);
  const put = (rowId: string, kind: Kind, body: unknown) => {
    const was = draft.get(rowId);
    if (was ? textOf(was.body) === textOf(body) : body === null) return;
    const verdict = judge({}, was, now);
    if (verdict.take) draft.put({ id: rowId, kind, version: verdict.version, editedAt: verdict.editedAt, body });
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
