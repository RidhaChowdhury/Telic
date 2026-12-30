import type { ConsentKind } from '../../../../src/contracts/consent';
import { readSyncId } from '../../../../src/contracts/records';
import { PHONES, type Caller, type D1Database } from '../../d1';

import type { Asked } from './check';
import { Draft, type Held } from './draft';
import type { OneSet } from './workout';

/** D1 takes a value of up to 2 MB, and a character is 3 bytes at most. */
const MAX_CHARS = 600_000;

interface Row {
  readonly id: string;
  readonly kind: string;
  readonly version: number;
  readonly edited_at: string;
  readonly body: string | null;
}
const COLUMNS = 'r.id, r.kind, r.version, r.edited_at, r.body';
const heldOf = (r: Row): Held => ({
  id: r.id,
  kind: r.kind,
  version: r.version,
  editedAt: r.edited_at,
  body: r.body === null ? null : (JSON.parse(r.body) as unknown),
});

export interface Read {
  readonly draft: Draft;
  /** The kinds of data with a yes. */
  readonly yes: ReadonlySet<string>;
  /** Where the clock stood. */
  readonly clock: number;
  /** All that was ever forgotten after a no, added up. It only grows, so the same sum means there was no no since. */
  readonly forgotten: number;
}

/** All that deciding these changes needs, as it is at one moment. */
export async function read(db: D1Database, person: string, asked: readonly Asked[]): Promise<Read> {
  const sentSets = asked.flatMap(
    (a) => a.whole?.exercises.flatMap((e) => e.sets.flatMap((s) => (s.id ? [`set:${s.id}`] : []))) ?? [],
  );
  const workoutsOfSets = asked.flatMap((a) =>
    a.kind === 'set' && !a.change.deleted ? [`session:${(a.change.body as OneSet).sessionId}`] : [],
  );
  const ids = JSON.stringify([...asked.map((a) => a.change.id), ...sentSets, ...workoutsOfSets]);
  // Whole workouts, and removed ones: both are about their sets too.
  const withSets = asked.filter((a) => a.whole !== undefined || (a.kind === 'session' && a.change.deleted));
  const workouts = JSON.stringify(withSets.map((a) => readSyncId(a.change.id)!.id));
  const [clock, yeses, forgotten, ...rows] = await db.batch([
    db.prepare('SELECT seq FROM sync_clock'),
    db.prepare('SELECT kind FROM consents WHERE person_id = ? AND granted = 1').bind(person),
    db.prepare('SELECT kind, version FROM version_floors WHERE person_id = ?').bind(person),
    db
      .prepare(`SELECT ${COLUMNS} FROM records r WHERE r.person_id = ?1 AND r.id IN (SELECT value FROM json_each(?2))`)
      .bind(person, ids),
    db
      .prepare(
        `SELECT ${COLUMNS} FROM records r
         WHERE r.person_id = ?1 AND r.kind = 'set' AND json_extract(r.body, '$.sessionId') IN (SELECT value FROM json_each(?2))`,
      )
      .bind(person, workouts),
    // A deleted set has only its id left, and that is never given to another. '/' comes right after '.'.
    db
      .prepare(
        `SELECT ${COLUMNS} FROM json_each(?2) w CROSS JOIN records r
         WHERE r.person_id = ?1 AND r.id >= 'set:' || w.value || '.' AND r.id < 'set:' || w.value || '/' AND r.body IS NULL`,
      )
      .bind(person, workouts),
  ]);
  const floors = new Map((forgotten?.results ?? []).map((r) => [String(r.kind), Number(r.version)]));
  return {
    forgotten: [...floors.values()].reduce((sum, v) => sum + v, 0),
    clock: Number(clock?.results[0]?.seq),
    yes: new Set(yeses?.results.map((r) => String(r.kind))),
    draft: new Draft(
      rows.flatMap((part) => (part.results as unknown as Row[]).map(heldOf)),
      floors,
    ),
  };
}

/** Nothing of this person was written or forgotten since the read, and every yes that counted still stands. */
const STILL_TRUE = `NOT EXISTS (
    SELECT 1 FROM records WHERE person_id = ?1 AND seq > ?2 AND seq <= (SELECT seq FROM sync_clock) - ?4
  ) AND NOT EXISTS (
    SELECT 1 FROM json_each(?3) n
    WHERE NOT EXISTS (SELECT 1 FROM consents WHERE person_id = ?1 AND kind = n.value AND granted = 1)
  ) AND (SELECT coalesce(sum(version), 0) FROM version_floors WHERE person_id = ?1) = ?5`;

/**
 * Stores what was decided, all of it or nothing. False when somebody wrote in between: then what was decided may be
 * wrong, and it has to be read and decided again. D1 has no transaction that spans a read and a write, so the check is
 * in every statement that writes.
 */
export async function save(
  db: D1Database,
  who: Caller,
  { draft, clock, forgotten }: Read,
  needs: ReadonlySet<ConsentKind>,
  removed: readonly string[],
  now: string,
): Promise<boolean> {
  const changed = draft.changed();
  // The old table may still have the text of something that is deleted now.
  const forget = db
    .prepare(
      `UPDATE entries SET body = NULL, deleted = 1
       WHERE id IN (SELECT value FROM json_each(?2)) AND device_id IN (${PHONES}) AND body IS NOT NULL`,
    )
    .bind(who.person, JSON.stringify(removed));
  if (changed.length === 0) {
    if (removed.length > 0) await forget.run();
    return true;
  }
  const guard = [who.person, clock, JSON.stringify([...needs]), changed.length, forgotten];
  const [, check] = await db.batch([
    // A number for each row. So a phone can go on from any of them, also in the middle of one call.
    db.prepare('UPDATE sync_clock SET seq = seq + ?').bind(changed.length),
    db.prepare(`SELECT ${STILL_TRUE} AS yes`).bind(...guard),
    ...asParameters(changed).map((rows) =>
      db
        .prepare(
          `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, device_id, received_at)
           SELECT ?1, c.value ->> 1, c.value ->> 2, c.value ->> 3, c.value ->> 4,
             (SELECT seq FROM sync_clock) - ?4 + (c.value ->> 0), c.value ->> 5, (c.value ->> 5) IS NULL, ?7, ?8
           FROM json_each(?6) c
           WHERE ${STILL_TRUE}
           ON CONFLICT (person_id, id) DO UPDATE SET version = excluded.version, edited_at = excluded.edited_at,
             seq = excluded.seq, body = excluded.body, deleted = excluded.deleted, device_id = excluded.device_id,
             received_at = excluded.received_at`,
        )
        .bind(...guard, rows, who.device, now),
    ),
    forget,
  ]);
  return check?.results[0]?.yes === 1;
}

/** The rows as JSON, in as few values as D1 takes. One bound value for each field would be ten times over its limit. */
function asParameters(changed: readonly Held[]): string[] {
  const out: string[] = [];
  let part: string[] = [];
  let size = 0;
  changed.forEach((r, i) => {
    const row = JSON.stringify([i + 1, r.id, r.kind, r.version, r.editedAt, r.body === null ? null : JSON.stringify(r.body)]);
    if (size + row.length > MAX_CHARS) {
      out.push(`[${part.join(',')}]`);
      [part, size] = [[], 0];
    }
    part.push(row);
    size += row.length + 1;
  });
  return [...out, `[${part.join(',')}]`];
}
