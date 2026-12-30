import type { z } from 'zod';

import type { PullResponse } from '../../../../src/contracts/api/payloads';
import { readSyncId } from '../../../../src/contracts/records';
import { joinSession } from '../../../../src/contracts/sessionParts';
import type { D1Database } from '../../d1';

import { liftsOf, type OneSet, type Session } from './workout';

type Pulled = z.infer<typeof PullResponse>;

interface Row {
  readonly id: string;
  readonly kind: string;
  readonly version: number;
  readonly edited_at: string;
  readonly seq: number;
  /** Null when deleted. */
  readonly body: string | null;
}
const SELECT = 'SELECT id, kind, version, edited_at, seq, body FROM records WHERE person_id = ?1';

/** What changed after a place in the person's history, oldest first. Every row has a number of its own, so that is the place. */
export async function pageSince(db: D1Database, person: string, since: number, limit: number): Promise<Pulled> {
  const { results } = await db
    .prepare(`${SELECT} AND seq > ?2 ORDER BY seq, id LIMIT ?3`)
    .bind(person, since, limit + 1)
    .all<Row>();
  const page = results.slice(0, limit);
  return {
    entries: page.flatMap(({ id, body, edited_at, version }) =>
      body === null ? [] : [{ id, body: JSON.parse(body) as unknown, updatedAt: edited_at, version }],
    ),
    deleted: page.filter((r) => r.body === null).map((r) => r.id),
    cursor: String(page.at(-1)?.seq ?? since),
    more: results.length > limit,
  };
}

/**
 * Everything at once, as builds before release 1 read it: a workout has its sets inside, and nothing says that a set is
 * a record. What was deleted is named by id alone, so a phone that fills up a backup does not bring it back.
 */
export async function everything(db: D1Database, person: string): Promise<Pulled> {
  const { results } = await db.prepare(`${SELECT} ORDER BY seq, id`).bind(person).all<Row>();
  const sets = new Map<string, OneSet[]>();
  for (const { kind, body } of results) {
    if (kind !== 'set' || body === null) continue;
    const set = JSON.parse(body) as OneSet;
    sets.set(set.sessionId, [...(sets.get(set.sessionId) ?? []), set]);
  }
  const whole = (id: string, body: unknown) =>
    liftsOf(body) ? joinSession(body as Session, sets.get(readSyncId(id)!.id) ?? []) : body;
  const shown = results.filter((r) => r.kind !== 'set');
  return {
    entries: shown.flatMap(({ id, kind, body, edited_at }) => {
      if (body === null) return [];
      const record = JSON.parse(body) as unknown;
      return [{ id, body: kind === 'session' ? whole(id, record) : record, updatedAt: edited_at }];
    }),
    deleted: shown.filter((r) => r.body === null).map((r) => r.id),
  };
}
