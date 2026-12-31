import { sql, type SQL } from 'drizzle-orm';

import { loadLog } from './logRepo';
import { first, migrate, type SyncDb } from './migrations';

/** The row of kv that holds what could not be read, as it was, in case it can be mended. */
const KEPT = 'damaged';

interface Damaged {
  what: string;
  body: string;
}

/** `migrate`, also when a row of the last build is damaged. */
export function update(db: SyncDb): void {
  withoutDamaged(db, () => migrate(db));
}

/** `loadLog`, also when a row is damaged. */
export function openLog(db: SyncDb) {
  return withoutDamaged(db, () => loadLog(db));
}

/**
 * One row that cannot be read would keep the whole log shut, at every start. So it is set aside and the rest opens.
 * Looked for only after something went wrong: a check of every row would cost time at each start.
 */
function withoutDamaged<T>(db: SyncDb, work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (setAside(db) === 0) throw error;
    return work();
  }
}

const notObject = (body: SQL) => sql`CASE WHEN json_valid(${body}) THEN json_type(${body}) <> 'object' ELSE 1 END`;

function setAside(db: SyncDb): number {
  const version = first<{ user_version: number }>(db, sql`PRAGMA user_version`)?.user_version ?? 0;
  // A new phone has no rows yet, so what went wrong is something else.
  if (version === 0) return 0;
  const moved = version >= 2;
  return db.transaction((tx) => {
    const found: Damaged[] = [];
    const take = (table: SQL, what: SQL, body: SQL, damaged: SQL = notObject(body)) => {
      const rows = tx.all<Damaged>(sql`SELECT ${what} AS what, ${body} AS body FROM ${table} WHERE ${damaged}`);
      if (rows.length > 0) tx.run(sql`DELETE FROM ${table} WHERE ${damaged}`);
      found.push(...rows);
      return rows;
    };

    if (moved) {
      const body = sql`body`;
      const noLifts = sql`(kind = 'session' AND json_valid(body) AND json_type(body, '$.exercises') IS NOT 'array')`;
      const records = sql`deleted = 0 AND (${notObject(body)} OR ${noLifts})`;
      // The server may have it. It names what it held long ago only when it is read from the start.
      if (take(sql`records`, sql`kind || ':' || id`, body, records).length > 0) tx.run(sql`DELETE FROM kv WHERE key = 'cursor'`);
    } else {
      take(sql`food_entries`, sql`'food:' || id`, sql`body`);
      take(sql`workout_sessions`, sql`'session:' || id`, sql`body`);
      take(sql`recovery_checks`, sql`'check:' || day`, sql`body`);
    }
    const kv = take(sql`kv`, sql`key`, sql`value`).map((x) => x.what);
    // Nobody can say which answers were sent, so all are sent again. A no must not stay behind.
    if (!moved && kv.includes('consentOutbox'))
      tx.run(
        sql`INSERT INTO kv (key, value, updated_at) SELECT 'consentOutbox', value, updated_at FROM kv WHERE key = 'consents'`,
      );

    if (found.length > 0) {
      const before = first<{ value: string }>(tx, sql`SELECT value FROM kv WHERE key = ${KEPT}`);
      const all = [...(before ? (JSON.parse(before.value) as { v: Damaged[] }).v : []), ...found];
      tx.run(
        sql`INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES (${KEPT}, ${JSON.stringify({ v: all })}, ${Date.now()})`,
      );
    }
    return found.length;
  });
}
