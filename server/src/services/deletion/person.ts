import { IDS_NOT_IN, type D1Database, type D1PreparedStatement } from '../../d1';

/** Everything the server holds about what a person did, said or agreed to. A test compares this with the database. */
const LOGS = ['records', 'consents', 'version_floors', 'coach_turns', 'coach_refusals', 'usage', 'counted'];
/**
 * The count of used free tries goes only with the person. Gone while the account still works, a deletion that stops half
 * way would give the tries back.
 */
const KEPT_WHILE_IT_WORKS: Record<string, string> = { usage: " AND period <> 'taste'" };

/**
 * The rows of ?1's phones, with those that a phone left behind. The old server passed some phones on without a word: then
 * either of the two people may have written what is still on it, so it goes with whoever is deleted first.
 */
const PHONES_OF = 'SELECT id FROM devices WHERE account_id = ?1 OR person_id = ?1';
/** Who ?1 was on a phone that only the old server has signed in: the same person, without a name. */
const NAMELESS = `SELECT p.id FROM devices d JOIN people p ON p.id = d.person_id
  WHERE d.account_id = ?1 AND p.id <> ?1 AND p.apple_sub IS NULL`;
/** The phones that ?1 has or had. What a phone leaves behind when it changes hands is named after it. */
const EVER_HAD = `SELECT CASE instr(id, ':left:') WHEN 0 THEN id ELSE substr(id, 1, instr(id, ':left:') - 1) END AS phone
  FROM (${PHONES_OF})`;
/** What was parked when one of those phones changed hands: it belongs to neither person (docs/SCHEMA.md, section 7). */
const PARKED = `SELECT parked.id FROM (${EVER_HAD})
  JOIN devices parked ON parked.id >= phone || ':parked:' AND parked.id < phone || ':parked;'`;
/**
 * What others left on those phones. With ?1's part and all that was parked gone, the numbers in these names have gaps,
 * and migration 0006 numbers a move by counting: it would give a number twice, or give one person's log to another. So
 * these get the name ?2 in place of the phone's, and the phone counts from the start again.
 */
const LEFT_BY_OTHERS = `SELECT l.id, ?2 || ':left:' || l.rowid AS name, l.account_id, l.created_at, l.person_id, l.seen_at
  FROM (SELECT DISTINCT phone FROM (${EVER_HAD}))
  JOIN devices l ON l.id >= phone || ':left:' AND l.id < phone || ':left;' AND l.person_id <> ?1`;

export interface ToDelete {
  readonly person: string;
  /** Null for who never signed in. */
  readonly sub: string | null;
  /** The person, and who they were without a name (NAMELESS). */
  readonly ids: readonly string[];
  /** Every id that RevenueCat may know them by: those, and the ones they joined with (`purchase_ids`). */
  readonly customers: readonly string[];
}

/** Null when they are gone already. */
export async function read(db: D1Database, person: string): Promise<ToDelete | null> {
  const [me, others, joined] = await db.batch<{ id?: string; apple_sub?: string | null }>([
    db.prepare('SELECT apple_sub FROM people WHERE id = ?1').bind(person),
    db.prepare(`SELECT id FROM people WHERE id IN (${NAMELESS})`).bind(person),
    db.prepare('SELECT customer_id AS id FROM purchase_ids WHERE person_id = ?1').bind(person),
  ]);
  const row = me?.results[0];
  if (!row) return null;
  const ids = [person, ...(others?.results ?? []).map((r) => String(r.id))];
  return {
    person,
    sub: row.apple_sub ?? null,
    ids,
    customers: [...new Set([...ids, ...(joined?.results ?? []).map((r) => String(r.id))])],
  };
}

/** The phone's row, token and Apple ID stay, so the person can try again when something outside does not answer. */
export async function deleteLogs(db: D1Database, who: ToDelete): Promise<void> {
  await db.batch(logsOf(db, who, KEPT_WHILE_IT_WORKS));
}

const logsOf = (db: D1Database, { person, ids }: ToDelete, kept: Record<string, string> = {}): D1PreparedStatement[] => [
  db.prepare(`DELETE FROM entries WHERE device_id IN (${PHONES_OF} UNION ALL ${PARKED})`).bind(person),
  ...LOGS.map((table) =>
    db
      .prepare(`DELETE FROM ${table} WHERE person_id IN (SELECT value FROM json_each(?1))${kept[table] ?? ''}`)
      .bind(JSON.stringify(ids)),
  ),
];

/**
 * The rest, all of it or nothing. No token of theirs works after this. False when a phone has joined them since they were
 * read: it brought an id that RevenueCat still has. Then they stay, and so do their phones, until that one is removed too.
 */
export async function deletePerson(db: D1Database, who: ToDelete): Promise<boolean> {
  const newName = crypto.randomUUID();
  const customers = JSON.stringify(who.customers);
  const allRemoved = `NOT EXISTS (${IDS_NOT_IN})`;
  const done = await db.batch([
    // Once more: another phone of theirs may have sent something since.
    ...logsOf(db, who),
    db.prepare(`DELETE FROM devices WHERE id IN (${PARKED})`).bind(who.person),
    ...[
      // An id that entries point to cannot change, so each row is copied, and the old one goes.
      `INSERT INTO devices (id, token_hash, account_id, created_at, person_id, seen_at)
       SELECT name, name, account_id, created_at, person_id, seen_at FROM (${LEFT_BY_OTHERS})`,
      `UPDATE entries SET device_id = l.name FROM (${LEFT_BY_OTHERS}) l WHERE entries.device_id = l.id`,
      `DELETE FROM devices WHERE id IN (SELECT id FROM (${LEFT_BY_OTHERS}))`,
    ].map((sql) => db.prepare(sql).bind(who.person, newName)),
    // The old server passed this phone on, and it has not called since. It is the other person's.
    db.prepare('UPDATE devices SET person_id = NULL WHERE person_id = ?1 AND account_id <> ?1').bind(who.person),
    db.prepare(`DELETE FROM devices WHERE (account_id = ?1 OR person_id = ?1) AND ${allRemoved}`).bind(who.person, customers),
    // Before the person, because the ids that say whether all are removed go with them.
    db.prepare(`DELETE FROM accounts WHERE id = ?1 AND ${allRemoved}`).bind(who.person, customers),
    db
      .prepare(
        `DELETE FROM people WHERE (id = ?1 OR (id IN (SELECT value FROM json_each(?3)) AND apple_sub IS NULL
           AND NOT EXISTS (SELECT 1 FROM devices WHERE person_id = people.id))) AND ${allRemoved}`,
      )
      .bind(who.person, customers, JSON.stringify(who.ids)),
    db.prepare('SELECT 1 FROM people WHERE id = ?1').bind(who.person),
  ]);
  return done.at(-1)?.results.length === 0;
}
