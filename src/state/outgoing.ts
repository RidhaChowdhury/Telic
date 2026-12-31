import type { ConsentKind } from '@/contracts/consent';
import { readSyncId, RECORDS } from '@/contracts/records';
import { bodyReader, idParts, type LogState } from '@/data/logModel';

/** What waits to be sent to the server, what has a yes, and what was refused. */

/** The kinds one yes on the backup screen covers. */
export const BACKUP_KINDS = ['training', 'food', 'recovery', 'body'] as const satisfies readonly ConsentKind[];

export const hasYes = (s: LogState, kind: ConsentKind) => s.consents[kind]?.granted === true;

/** The yes a record needs before it may leave the phone. Null for a kind this version does not know. */
export function consentFor(syncId: string): ConsentKind | null {
  const read = readSyncId(syncId);
  return read ? RECORDS[read.kind].consent : null;
}

export interface Pending {
  readonly id: string;
  readonly deleted: boolean;
  readonly body: unknown;
  readonly editedAt: string;
  readonly baseVersion: number;
}

const waitingIds = (s: LogState) => Object.keys(s.marks).filter((id) => s.marks[id]!.dirty);

/** Records with what is in them, ready for the server. Removed ones come back as deletions. */
export function pendingChanges(s: LogState, ids: readonly string[] = waitingIds(s)): Pending[] {
  const read = bodyReader(s);
  return ids.flatMap((id) => {
    const mark = s.marks[id];
    if (!mark) return [];
    const body = mark.deleted ? null : (read(id) ?? null);
    return [{ id, deleted: mark.deleted, body, editedAt: mark.editedAt, baseVersion: mark.version }];
  });
}

/** Everything there is a yes for that the server does not have. */
export const syncable = (s: LogState) => pendingChanges(s, syncableIds(s));

/** The ids alone. Finding every body in a large import is slow, and most callers need few of them. */
export const syncableIds = (s: LogState): string[] =>
  waitingIds(s).filter((id) => {
    const kind = consentFor(id);
    return kind !== null && hasYes(s, kind);
  });

/** What a sync sends. A workout goes before its sets: the server gives no set to a workout it does not have. */
export function unsentIds(s: LogState): string[] {
  const ids = syncableIds(s).filter((id) => s.marks[id]!.refused === null);
  const isSet = (id: string) => id.startsWith('set:');
  return [...ids.filter((id) => !isSet(id)), ...ids.filter(isSet)];
}

/** What the server would not take, and why. It stays on this phone, and is sent again once the person changes it. */
export function refusedRecords(s: LogState): { kind: string; body: unknown; reason: string }[] {
  const ids = syncableIds(s).filter((id) => s.marks[id]!.refused !== null);
  const read = bodyReader(s);
  return ids.map((id) => ({ kind: idParts(id)[0], body: read(id), reason: s.marks[id]!.refused! }));
}

const REFUSED_NAMES: Readonly<Record<string, string>> = {
  food: 'A food',
  water: 'A drink',
  check: 'A recovery check',
  session: 'A workout',
  set: 'A set',
  routine: 'A routine',
  program: 'A program',
  exercise: 'An exercise',
  profile: 'Your profile',
  lifting: 'Your lifting settings',
};

/** What to say about it in place of "Waiting to back up.", which would never end. Null when nothing was refused. */
export function refusedLine(s: LogState): string | null {
  const all = refusedRecords(s);
  const [first] = all;
  if (!first) return null;
  if (all.length > 1) return `${all.length} records could not be backed up. They are only on this iPhone.`;
  const { title, name, item } = (first.body ?? {}) as { title?: string; name?: string; item?: { name?: string } };
  const called = title ?? name ?? item?.name;
  const what = `${REFUSED_NAMES[first.kind] ?? 'A record'}${called ? `, ${called},` : ''}`;
  return `${what} ${first.reason === 'too_large' ? 'is too large to back up' : 'could not be backed up'}. It is only on this iPhone.`;
}
