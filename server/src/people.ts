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

/** What stands in `token_hash` once no token hashes to it. */
const ENDED = /^(ended|left|parked):/;

/**
 * Signs a phone out: nobody can call with this token again. The phone's row stays, because what was sent before release 1
 * hangs on it, and so does everything the person has backed up. It goes by the token and not by the phone, because a
 * sign-in at the same moment can give the token a row of its own.
 */
export const endToken = (db: D1Database, tokenHash: string) =>
  db.prepare("UPDATE devices SET token_hash = 'ended:' || id WHERE token_hash = ?").bind(tokenHash).run();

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

/**
 * ?1 joins ?2, as long as ?2 is still nameless and ?1 is who has the Apple ID ?3. Another sign-in may have been first
 * since the read, and D1 has no transaction over both, so every statement of a join asks again.
 */
const STILL_JOINS = `EXISTS (SELECT 1 FROM people WHERE id = ?2 AND apple_sub IS NULL)
  AND EXISTS (SELECT 1 FROM people WHERE id = ?1 AND apple_sub = ?3)`;

/** Each gets a new number, so the person's other phones read it as something new. */
const moveRecords = (db: D1Database, to: string, from: string, sub: string): D1PreparedStatement[] => [
  db
    .prepare(
      `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, deleted, device_id, received_at)
       SELECT ?1, id, kind,
         max(version, 1 + coalesce((SELECT f.version FROM version_floors f WHERE f.person_id = ?1 AND f.kind = records.kind), 0)),
         edited_at, (SELECT seq FROM sync_clock) + row_number() OVER (ORDER BY seq, id),
         body, deleted, device_id, received_at
       FROM records WHERE person_id = ?2 AND ${STILL_JOINS}
       ON CONFLICT (person_id, id) DO UPDATE SET version = max(records.version, excluded.version) + 1,
         edited_at = excluded.edited_at, seq = excluded.seq, body = excluded.body, deleted = excluded.deleted,
         device_id = excluded.device_id, received_at = excluded.received_at
       WHERE excluded.edited_at > records.edited_at`,
    )
    .bind(to, from, sub),
  db.prepare(`DELETE FROM records WHERE person_id = ?2 AND ${STILL_JOINS}`).bind(to, from, sub),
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

/** The phone ?1, while it is still as the old server left it: moved from the person ?2 to who has the Apple ID ?3. */
const MOVED = `devices d WHERE d.id = ?1 AND d.person_id = ?2 AND d.account_id <> d.person_id
  AND EXISTS (SELECT 1 FROM people WHERE id = d.account_id AND apple_sub = ?3)`;
/** How many rows of this name the phone has. Each move gets its own, so no copy ever replaces another. */
const rowsOf = (name: 'left' | 'parked') =>
  `(SELECT count(*) FROM devices x WHERE x.id >= ?1 || ':${name}:' AND x.id < ?1 || ':${name};')`;

/**
 * The old server moved this phone to somebody else, and did not say when. So nobody can tell who wrote what is in the
 * old table for it, except where the first person has the same id from then or later. Those go to a row of the first
 * person, and all others are parked on a row of nobody. The rule and its reason are in docs/SCHEMA.md, section 7.
 * Migration 0006 does the same for the phones that had moved by then.
 */
const leaveEntries = (db: D1Database, device: string, first: string, sub: string): D1PreparedStatement[] =>
  [
    `INSERT INTO devices (id, token_hash, account_id, created_at, person_id, seen_at)
     SELECT ?1 || ':left:' || ${rowsOf('left')}, 'left:' || ?1 || ':' || ${rowsOf('left')},
       (SELECT id FROM accounts WHERE id = ?2), d.created_at, ?2, d.seen_at FROM ${MOVED}`,
    `INSERT INTO devices (id, token_hash, created_at, seen_at)
     SELECT ?1 || ':parked:' || ${rowsOf('parked')}, 'parked:' || ?1 || ':' || ${rowsOf('parked')}, d.created_at, d.seen_at
     FROM ${MOVED}`,
    `UPDATE entries SET device_id = ?1 || CASE
       WHEN EXISTS (SELECT 1 FROM records r WHERE r.person_id = ?2 AND r.id = entries.id AND r.edited_at >= entries.updated_at)
       THEN ':left:' ELSE ':parked:' END || (${rowsOf('parked')} - 1)
     WHERE device_id = ?1 AND EXISTS (SELECT 1 FROM ${MOVED})`,
  ].map((sql) => db.prepare(sql).bind(device, first, sub));

/**
 * Names the nameless person of this phone, or joins the phone to the person who has this Apple ID. A yes given on this
 * phone comes along, and the later answer counts. A no does not: it was about what this one phone had sent. All of that
 * which still has content is deleted here, and never reaches the backup. For the whole person the no would erase the
 * backup of their other phones, on the way to getting it back. What the person had deleted on this phone does come
 * along, also when they said no after it: they made that deletion themselves, and the later edit wins, as anywhere else.
 * `accounts` is written too, so the old server still knows the person if it has to come back.
 *
 * Records belong to a person. Those of a nameless one move along, and of two with the same id the later edit counts.
 * Those of somebody with another Apple ID stay with them. What was sent before release 1 is in the old table, with the
 * phone's row, so a phone that changes from one Apple ID to another gets a new row and leaves that behind too.
 * Null when the phone was signed out while this ran: its token has ended, and must not come back with the new row.
 * `already`: the old server made the change. The row is the second person's from now on, and what is on it from before
 * is put away.
 */
export async function signIn(
  db: D1Database,
  from: { device: string; person: string | null },
  who: { sub: string; name: string | null },
  now: string,
  already = false,
): Promise<Caller | null> {
  const first = await trySignIn(db, from, who, now, already);
  if (!first || first.took) return first && first.caller;
  // Another sign-in of this phone was first, so this person has a name by now, or is gone.
  const { device } = first.caller;
  const phone = await db.prepare('SELECT person_id FROM devices WHERE id = ?').bind(device).first<{ person_id: string | null }>();
  const second = await trySignIn(db, { device, person: phone?.person_id ?? null }, who, now, already);
  if (!second || second.took) return second && second.caller;
  // Better no answer than somebody else's log.
  throw new Error('The tables disagree about an Apple ID');
}

/** Changes nothing about the phone when `took` is false. Null when no phone can call with its token any more. */
async function trySignIn(
  db: D1Database,
  from: { device: string; person: string | null },
  who: { sub: string; name: string | null },
  now: string,
  already: boolean,
): Promise<{ took: boolean; caller: Caller } | null> {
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
  const wasElse = already && !nameless && from.person !== person ? from.person : null;
  const token = leaves
    ? await db.prepare('SELECT token_hash FROM devices WHERE id = ?').bind(from.device).first<{ token_hash: string }>()
    : null;
  if (leaves && (!token || ENDED.test(token.token_hash))) return null;
  const done = await db.batch([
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
               SELECT ?1, kind, granted, at, wording FROM consents
               WHERE person_id = ?2 AND granted = 1 AND ${STILL_JOINS}
               ${LATER_ANSWER}`,
            )
            .bind(person, from.person, who.sub),
          ...moveRecords(db, person, from.person, who.sub),
        ]
      : []),
    ...(wasElse ? leaveEntries(db, from.device, wasElse, who.sub) : []),
    ...(token
      ? [
          // No token hashes to this, so nobody can call as the old row any more. The token may have ended since it was
          // read, so it is taken from the old row only while it is there, and the new row gets it only if this took it.
          db
            .prepare(
              `UPDATE devices SET token_hash = 'left:' || id || ':' || ?5, person_id = ?1, account_id = ?1
               WHERE id = ?2 AND token_hash = ?6 AND EXISTS (SELECT 1 FROM people WHERE id = ?3 AND apple_sub = ?4)`,
            )
            .bind(from.person, from.device, person, who.sub, device, token.token_hash),
          db
            .prepare(
              `INSERT INTO devices (id, token_hash, created_at, person_id, account_id, seen_at)
               SELECT ?1, ?2, ?3, id, id, ?3 FROM people WHERE id = ?4 AND apple_sub = ?5
                 AND EXISTS (SELECT 1 FROM devices WHERE id = ?6 AND token_hash = 'left:' || ?6 || ':' || ?1)`,
            )
            .bind(device, token.token_hash, now, person, who.sub, from.device),
        ]
      : joins
        ? [
            db
              .prepare(`UPDATE devices SET person_id = ?1, account_id = ?1 WHERE id = ?4 AND ${STILL_JOINS}`)
              .bind(person, from.person, who.sub, device),
          ]
        : [
            db
              .prepare(
                `UPDATE devices SET person_id = ?1, account_id = ?1
                 WHERE id = ?2 AND EXISTS (SELECT 1 FROM people WHERE id = ?1 AND apple_sub = ?3)`,
              )
              .bind(person, device, who.sub),
          ]),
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
    db
      .prepare(
        `SELECT 1 AS yes FROM devices d JOIN people p ON p.id = d.person_id
         WHERE d.id = ?1 AND p.id = ?2 AND p.apple_sub = ?3`,
      )
      .bind(device, person, who.sub),
  ]);
  const took = done.at(-1)?.results[0]?.yes === 1;
  return { took, caller: { device: took ? device : from.device, person, signedIn: true } };
}
