import { forgetRefused } from './consents';
import { LATER_ANSWER, type Caller, type D1Database, type D1PreparedStatement } from './d1';

/** A phone's first need for the server makes a nameless person. */
export async function register(db: D1Database, tokenHash: string, adult: boolean, now: string): Promise<void> {
  const device = crypto.randomUUID();
  const person = crypto.randomUUID();
  await db.batch([
    db.prepare('INSERT INTO people (id, adult, created_at, seen_at) VALUES (?1, ?2, ?3, ?3)').bind(person, adult ? 1 : null, now),
    db
      .prepare('INSERT INTO devices (id, token_hash, created_at, person_id, seen_at) VALUES (?1, ?2, ?3, ?4, ?3)')
      .bind(device, tokenHash, now, person),
  ]);
}

/** Who is asking. A phone the old server registered or signed in after migration 0002 gets its person here. */
export async function callerOf(db: D1Database, tokenHash: string, now: string): Promise<Caller | null> {
  const phone = await db
    .prepare(
      `SELECT d.id, d.person_id, d.account_id, a.apple_sub, p.apple_sub IS NOT NULL AS signed_in
       FROM devices d LEFT JOIN accounts a ON a.id = d.account_id LEFT JOIN people p ON p.id = d.person_id
       WHERE d.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<{ id: string; person_id: string | null; account_id: string | null; apple_sub: string | null; signed_in: number }>();
  if (!phone) return null;
  if (phone.account_id && phone.apple_sub && phone.account_id !== phone.person_id) {
    return signIn(db, { device: phone.id, person: phone.person_id }, { sub: phone.apple_sub, name: null }, now, true);
  }
  if (phone.person_id) return { device: phone.id, person: phone.person_id, signedIn: phone.signed_in === 1 };
  await db.batch([
    db
      .prepare('INSERT INTO people (id, created_at, seen_at) VALUES (?1, ?2, ?2) ON CONFLICT (id) DO NOTHING')
      .bind(phone.id, now),
    db.prepare('UPDATE devices SET person_id = ?1 WHERE id = ?1 AND person_id IS NULL').bind(phone.id),
  ]);
  return { device: phone.id, person: phone.id, signedIn: false };
}

const raiseClock = (db: D1Database, person: string) =>
  db
    .prepare('UPDATE sync_clock SET seq = max(seq, coalesce((SELECT max(seq) FROM records WHERE person_id = ?1), 0))')
    .bind(person);

/** Each gets a new number, so the person's other phones read it as something new. */
const moveRecords = (db: D1Database, from: string, to: string): D1PreparedStatement[] => [
  db
    .prepare(
      `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, device_id, received_at)
       SELECT ?1, id, kind,
         max(version, 1 + coalesce((SELECT f.version FROM version_floors f WHERE f.person_id = ?1 AND f.kind = records.kind), 0)),
         edited_at, (SELECT seq FROM sync_clock) + row_number() OVER (ORDER BY seq, id),
         body, deleted, device_id, received_at
       FROM records WHERE person_id = ?2
       ON CONFLICT (person_id, id) DO UPDATE SET version = max(records.version, excluded.version) + 1,
         edited_at = excluded.edited_at, seq = excluded.seq, body = excluded.body, deleted = excluded.deleted,
         device_id = excluded.device_id, received_at = excluded.received_at
       WHERE excluded.edited_at > records.edited_at`,
    )
    .bind(to, from),
  db.prepare('DELETE FROM records WHERE person_id = ?').bind(from),
  raiseClock(db, to),
  // A workout that this phone had removed leaves nothing of itself behind but ids, as in services/sync/decide.ts.
  db
    .prepare(
      `UPDATE records SET version = version + 1, edited_at = gone.at, body = NULL, deleted = 1,
         seq = (SELECT seq FROM sync_clock) + gone.place
       FROM (
         SELECT s.id, w.edited_at AS at, row_number() OVER (ORDER BY s.id) AS place
         FROM records w JOIN records s ON s.person_id = w.person_id AND s.kind = 'set'
           AND json_extract(s.body, '$.sessionId') = substr(w.id, 9)
         WHERE w.person_id = ?1 AND w.kind = 'session' AND w.deleted = 1
       ) gone
       WHERE records.person_id = ?1 AND records.id = gone.id`,
    )
    .bind(to),
  raiseClock(db, to),
];

/**
 * Names the nameless person of this phone, or joins the phone to the person who has this Apple ID. A yes given on this
 * phone comes along, and the later answer counts. A no does not: it was about what this one phone had sent, and that is
 * deleted here. For the whole person it would erase the backup of their other phones, on the way to getting it back.
 * `accounts` is written too, so the old server still knows the person if it has to come back.
 *
 * Records belong to a person. Those of a nameless one move along, and of two with the same id the later edit counts.
 * Those of somebody with another Apple ID stay with them. What was sent before release 1 is in the old table, with the
 * phone's row, so a phone that changes from one Apple ID to another gets a new row and leaves that behind too.
 * `already`: the old server made the change, and the second person has read and written under that row since. Then it
 * stays theirs, or the first person would get what the second one wrote.
 */
export async function signIn(
  db: D1Database,
  from: { device: string; person: string | null },
  who: { sub: string; name: string | null },
  now: string,
  already = false,
): Promise<Caller> {
  const known = await db
    .prepare('SELECT id FROM accounts WHERE apple_sub = ?1 UNION SELECT id FROM people WHERE apple_sub = ?1 LIMIT 1')
    .bind(who.sub)
    .first<{ id: string }>();
  const before = from.person
    ? await db
        .prepare('SELECT id, adult, apple_sub FROM people WHERE id = ?')
        .bind(from.person)
        .first<{ adult: number | null; apple_sub: string | null }>()
    : null;
  const nameless = before !== null && before.apple_sub === null;
  const person = known?.id ?? (nameless && from.person ? from.person : crypto.randomUUID());
  const joins = nameless && from.person !== null && from.person !== person;
  const leaves = !already && before !== null && !nameless && from.person !== person;
  const device = leaves ? crypto.randomUUID() : from.device;
  const token = leaves
    ? await db.prepare('SELECT token_hash FROM devices WHERE id = ?').bind(from.device).first<{ token_hash: string }>()
    : null;
  await db.batch([
    db
      .prepare(
        `INSERT INTO accounts (id, apple_sub, name, created_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (id) DO UPDATE SET name = coalesce(excluded.name, accounts.name)
         WHERE accounts.apple_sub = excluded.apple_sub`,
      )
      .bind(person, who.sub, who.name, now),
    db
      .prepare(
        `INSERT INTO people (id, apple_sub, name, adult, created_at, seen_at)
         VALUES (?1, ?2, (SELECT name FROM accounts WHERE id = ?1), ?3, ?4, ?4)
         ON CONFLICT (id) DO UPDATE SET apple_sub = excluded.apple_sub, name = coalesce(excluded.name, people.name),
           adult = coalesce(people.adult, excluded.adult), seen_at = excluded.seen_at
         WHERE people.apple_sub IS NULL OR people.apple_sub = excluded.apple_sub`,
      )
      .bind(person, who.sub, before?.adult ?? null, now),
    ...(joins && from.person
      ? [
          ...forgetRefused(db, from.person),
          db
            .prepare(
              `INSERT INTO consents (person_id, kind, granted, at, wording)
               SELECT ?1, kind, granted, at, wording FROM consents WHERE person_id = ?2 AND granted = 1
               ${LATER_ANSWER}`,
            )
            .bind(person, from.person),
          ...moveRecords(db, from.person, person),
        ]
      : []),
    ...(token
      ? [
          // No token hashes to this, so nobody can call as the old row any more.
          db
            .prepare("UPDATE devices SET token_hash = 'left:' || id, person_id = ?1, account_id = ?1 WHERE id = ?2")
            .bind(from.person, from.device),
          db
            .prepare(
              'INSERT INTO devices (id, token_hash, created_at, person_id, account_id, seen_at) VALUES (?1, ?2, ?3, ?4, ?4, ?3)',
            )
            .bind(device, token.token_hash, now, person),
        ]
      : [db.prepare('UPDATE devices SET person_id = ?1, account_id = ?1 WHERE id = ?2').bind(person, device)]),
    ...(joins
      ? [
          db
            .prepare(
              'DELETE FROM people WHERE id = ?1 AND apple_sub IS NULL AND NOT EXISTS (SELECT 1 FROM devices WHERE person_id = ?1)',
            )
            .bind(from.person),
        ]
      : []),
    ...forgetRefused(db, person),
  ]);
  // Two sign-ins of one phone at the same moment both saw a nameless person. The first has named them, so the second
  // is somebody else, and is looked at again.
  const named = await db.prepare('SELECT apple_sub FROM people WHERE id = ?').bind(person).first<{ apple_sub: string }>();
  if (named?.apple_sub !== who.sub) return signIn(db, { device, person }, who, now, already);
  return { device, person, signedIn: true };
}
