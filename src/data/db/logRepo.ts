import { and, eq, sql } from 'drizzle-orm';

import type { ConsentKind } from '@/contracts/consent';
import { isKind, RECORDS, syncId, type Kind, type RecordKind } from '@/contracts/records';
import { bodyReader, EMPTY_LOG, idParts, withBodies, type Answer, type LogState, type Mark } from '@/data/logModel';

import type { SyncDb } from './migrations';
import { consents, kv, records, schema } from './schema';

/** What the log keeps that is no record and no answer, one row of kv each. */
const KV_KEYS = ['entitlement', 'lastSyncAt', 'cursor', 'bases'] as const;
type KvKey = (typeof KV_KEYS)[number];

/** SQLite takes 999 values in one statement, and a record has 11. */
const ROWS_AT_ONCE = 80;

/** True when nothing has been written yet, so a one-time import can run. */
export function isEmpty(db: SyncDb): boolean {
  const none = (rows: readonly unknown[]) => rows.length === 0;
  return (
    none(db.select({ key: kv.key }).from(kv).limit(1).all()) && none(db.select({ id: records.id }).from(records).limit(1).all())
  );
}

/** Empties every table, and writes over what was in them, so nothing can be read back out of the file. */
export function eraseLog(db: SyncDb): void {
  db.run(sql`PRAGMA secure_delete = ON`);
  db.transaction((tx) => {
    for (const table of Object.values(schema)) tx.delete(table).run();
  });
  // The journal beside the file still holds the old pages.
  db.run(sql`PRAGMA wal_checkpoint(TRUNCATE)`);
}

/** Read the whole log back. What was never written has its default. */
export function loadLog(db: SyncDb): LogState {
  const kept = new Map(
    db
      .select()
      .from(kv)
      .all()
      .map((row) => [row.key, (row.value as { v: unknown }).v]),
  );
  const own = Object.fromEntries(KV_KEYS.flatMap((key) => (kept.has(key) ? [[key, kept.get(key)]] : [])));

  const marks: Record<string, Mark> = {};
  const bodies = new Map<string, unknown>();
  // In the order they came in, which is the order of a list that has no time.
  for (const row of db
    .select()
    .from(records)
    .orderBy(sql`rowid`)
    .all()) {
    // A newer app may have left kinds that this one does not know. They have ids like any other.
    const id = syncId(row.kind as Kind, row.id);
    const { version, editedAt, dirty, deleted, refused } = row;
    marks[id] = { version, editedAt, dirty, deleted, refused };
    if (!deleted) bodies.set(id, row.body);
  }

  const answers: Partial<Record<ConsentKind, Answer>> = {};
  const consentOutbox: Record<string, number> = {};
  for (const { kind, sent, ...answer } of db.select().from(consents).all()) {
    answers[kind as ConsentKind] = answer;
    if (!sent) consentOutbox[kind] = 0;
  }
  return withBodies({ ...EMPTY_LOG, ...own, marks, consents: answers, consentOutbox }, bodies);
}

/**
 * Write only what changed between two states, in one transaction. Every record has a mark, and a new one with every
 * change, so a reference check is enough to find them. Pass EMPTY_LOG as prev to write a whole state.
 */
export function writeChanges(db: SyncDb, prev: LogState, next: LogState, now = Date.now()): void {
  if (prev === next) return;
  const changed = Object.keys(next.marks).filter((id) => prev.marks[id] !== next.marks[id]);
  const gone = Object.keys(prev.marks).filter((id) => !next.marks[id]);
  const read = bodyReader(next);
  db.transaction((tx) => {
    for (const key of KV_KEYS) if (prev[key] !== next[key] || prev === EMPTY_LOG) putKv(tx, key, next[key], now);
    putConsents(tx, prev, next);
    for (const which of gone) {
      const [kind, id] = idParts(which);
      tx.delete(records)
        .where(and(eq(records.kind, kind), eq(records.id, id)))
        .run();
    }
    for (let i = 0; i < changed.length; i += ROWS_AT_ONCE)
      tx.insert(records)
        .values(changed.slice(i, i + ROWS_AT_ONCE).map((id) => rowOf(id, next.marks[id]!, read(id))))
        .onConflictDoUpdate({ target: [records.kind, records.id], set: REPLACED })
        .run();
  });
}

/** Each column but the key, from the new row. */
const REPLACED = {
  day: sql`excluded.day`,
  at: sql`excluded.at`,
  parent: sql`excluded.parent`,
  body: sql`excluded.body`,
  version: sql`excluded.version`,
  editedAt: sql`excluded.edited_at`,
  deleted: sql`excluded.deleted`,
  dirty: sql`excluded.dirty`,
  refused: sql`excluded.refused`,
};

function rowOf(which: string, mark: Mark, content: unknown): typeof records.$inferInsert {
  const [kind, id] = idParts(which);
  const columns: RecordKind | null = isKind(kind) ? RECORDS[kind] : null;
  const body = mark.deleted ? null : content;
  const column = (name: string | undefined) => {
    const value = name && body ? (body as Record<string, unknown>)[name] : null;
    return typeof value === 'string' ? value : null;
  };
  return { kind, id, day: column(columns?.day), at: column(columns?.at), parent: column(columns?.parent), body, ...mark };
}

function putConsents(db: SyncDb, prev: LogState, next: LogState) {
  for (const kind of Object.keys(next.consents) as ConsentKind[]) {
    const sent = !(kind in next.consentOutbox);
    if (prev.consents[kind] === next.consents[kind] && sent === !(kind in prev.consentOutbox)) continue;
    const { granted, at, wording } = next.consents[kind]!;
    const answer = { granted, at, wording, sent };
    db.insert(consents)
      .values({ kind, ...answer })
      .onConflictDoUpdate({ target: consents.kind, set: answer })
      .run();
  }
}

function putKv(db: SyncDb, key: KvKey, value: unknown, now: number) {
  // JSON columns can't hold a bare null, so wrap every value.
  const stored = { v: value };
  db.insert(kv)
    .values({ key, value: stored, updatedAt: now })
    .onConflictDoUpdate({ target: kv.key, set: { value: stored, updatedAt: now } })
    .run();
}
