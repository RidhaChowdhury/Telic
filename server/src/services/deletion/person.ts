import type { D1Database, D1PreparedStatement } from '../../d1';

/** Everything the server holds about what a person did, said or agreed to. A test compares this with the database. */
const LOGS = ['records', 'consents', 'version_floors', 'coach_turns', 'coach_refusals', 'usage', 'counted'];

/**
 * The rows of ?1's phones, with those that a phone left behind. The old server passed some phones on without a word: then
 * either of the two people may have written what is still on it, so it goes with whoever is deleted first.
 */
const PHONES_OF = 'SELECT id FROM devices WHERE account_id = ?1 OR person_id = ?1';
/** Who ?1 was on a phone that only the old server has signed in: the same person, without a name. */
const NAMELESS = `SELECT p.id FROM devices d JOIN people p ON p.id = d.person_id
  WHERE d.account_id = ?1 AND p.id <> ?1 AND p.apple_sub IS NULL`;
/** What was parked when one of those phones changed hands: it belongs to neither person (docs/SCHEMA.md, section 7). */
const PARKED = `SELECT parked.id FROM (
    SELECT CASE instr(id, ':left:') WHEN 0 THEN id ELSE substr(id, 1, instr(id, ':left:') - 1) END AS phone FROM (${PHONES_OF})
  ) JOIN devices parked ON parked.id >= phone || ':parked:' AND parked.id < phone || ':parked;'`;

export interface ToDelete {
  readonly person: string;
  /** Null for who never signed in. */
  readonly sub: string | null;
  /** The person, and who they were without a name (NAMELESS). */
  readonly ids: readonly string[];
  readonly bought: boolean;
}

/** Null when they are gone already. */
export async function read(db: D1Database, person: string): Promise<ToDelete | null> {
  const [me, others, bought] = await db.batch<{ id?: string; apple_sub?: string | null }>([
    db.prepare('SELECT apple_sub FROM people WHERE id = ?1').bind(person),
    db.prepare(`SELECT id FROM people WHERE id IN (${NAMELESS})`).bind(person),
    db
      .prepare(
        `SELECT 1 FROM entitlements WHERE (plan <> 'free' OR state <> 'none') AND person_id IN (SELECT ?1 UNION ${NAMELESS})`,
      )
      .bind(person),
  ]);
  const row = me?.results[0];
  if (!row) return null;
  return {
    person,
    sub: row.apple_sub ?? null,
    ids: [person, ...(others?.results ?? []).map((r) => String(r.id))],
    bought: (bought?.results.length ?? 0) > 0,
  };
}

/** The phone's row, token and Apple ID stay, so the person can try again when something outside does not answer. */
export async function deleteLogs(db: D1Database, who: ToDelete): Promise<void> {
  await db.batch(logsOf(db, who));
}

const logsOf = (db: D1Database, { person, ids }: ToDelete): D1PreparedStatement[] => [
  db.prepare(`DELETE FROM entries WHERE device_id IN (${PHONES_OF} UNION ALL ${PARKED})`).bind(person),
  ...LOGS.map((table) =>
    db.prepare(`DELETE FROM ${table} WHERE person_id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids)),
  ),
];

/** The rest, all of it or nothing. No token of theirs works after this. */
export async function deletePerson(db: D1Database, who: ToDelete): Promise<void> {
  await db.batch([
    // Once more: another phone of theirs may have sent something since.
    ...logsOf(db, who),
    db.prepare(`DELETE FROM devices WHERE id IN (${PARKED})`).bind(who.person),
    // The old server passed this phone on, and it has not called since. It is the other person's.
    db.prepare('UPDATE devices SET person_id = NULL WHERE person_id = ?1 AND account_id <> ?1').bind(who.person),
    db.prepare('DELETE FROM devices WHERE account_id = ?1 OR person_id = ?1').bind(who.person),
    db
      .prepare(
        `DELETE FROM people WHERE id = ?1 OR (id IN (SELECT value FROM json_each(?2)) AND apple_sub IS NULL
           AND NOT EXISTS (SELECT 1 FROM devices WHERE person_id = people.id))`,
      )
      .bind(who.person, JSON.stringify(who.ids)),
    db.prepare('DELETE FROM accounts WHERE id = ?1').bind(who.person),
  ]);
}
