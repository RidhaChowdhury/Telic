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

/**
 * Signs a phone out: nobody can call with this token again. The phone's row stays, because what was sent before release 1
 * hangs on it, and so does everything the person has backed up. It goes by the token and not by the phone, because a
 * sign-in at the same moment can give the token a row of its own.
 */
export const endToken = (db: D1Database, tokenHash: string) =>
  db.prepare("UPDATE devices SET token_hash = 'ended:' || id WHERE token_hash = ?").bind(tokenHash).run();

/**
 * Whose phone has this token, null when no phone has it. Only to count by: nothing is written, and nobody may be
 * answered on the strength of it.
 */
export const phoneWith = (db: D1Database, tokenHash: string) =>
  db
    .prepare('SELECT coalesce(account_id, person_id) AS person FROM devices WHERE token_hash = ?')
    .bind(tokenHash)
    .first<{ person: string | null }>();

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
    return signIn(db, tokenHash, { sub: phone.apple_sub, name: null }, now, true);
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

/** After rows were numbered on from the clock, so the next one to write goes on above them. */
export const raiseClock = (db: D1Database, person: string) =>
  db
    .prepare('UPDATE sync_clock SET seq = max(seq, coalesce((SELECT max(seq) FROM records WHERE person_id = ?1), 0))')
    .bind(person);

/**
 * ?1 joins ?2, as long as ?2 is still nameless, ?1 is who has the Apple ID ?3, and the phone of ?2 has the token ?4.
 * Another call may have been first since the read, and D1 has no transaction over both, so every statement of a join
 * asks again.
 */
const STILL_JOINS = `EXISTS (SELECT 1 FROM people WHERE id = ?2 AND apple_sub IS NULL)
  AND EXISTS (SELECT 1 FROM people WHERE id = ?1 AND apple_sub = ?3)
  AND EXISTS (SELECT 1 FROM devices WHERE token_hash = ?4 AND person_id = ?2)`;

/** Each gets a new number, so the person's other phones read it as something new. */
const moveRecords = (db: D1Database, to: string, from: string, sub: string, token: string): D1PreparedStatement[] => [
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
    .bind(to, from, sub, token),
  db.prepare(`DELETE FROM records WHERE person_id = ?2 AND ${STILL_JOINS}`).bind(to, from, sub, token),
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
 * The plan and the used tries of the nameless person ?2 go to ?1 with the rest. RevenueCat goes on knowing a purchase by
 * the id it was made under, so that id is kept. Counts add up: what was used before and after a reinstall is used.
 */
const movePurchases = (
  db: D1Database,
  to: string,
  from: string,
  sub: string,
  token: string,
  now: string,
): D1PreparedStatement[] => [
  db
    .prepare(
      `INSERT INTO purchase_ids (customer_id, person_id, added_at) SELECT ?2, ?1, ?5 WHERE ${STILL_JOINS}
       ON CONFLICT (customer_id) DO UPDATE SET person_id = excluded.person_id`,
    )
    .bind(to, from, sub, token, now),
  ...[
    `INSERT INTO usage (person_id, what, period, used)
     SELECT ?1, what, period, used FROM usage WHERE person_id = ?2 AND ${STILL_JOINS}
     ON CONFLICT (person_id, what, period) DO UPDATE SET used = usage.used + excluded.used`,
    `DELETE FROM usage WHERE person_id = ?2 AND ${STILL_JOINS}`,
    `INSERT OR IGNORE INTO counted (person_id, id, at) SELECT ?1, id, at FROM counted WHERE person_id = ?2 AND ${STILL_JOINS}`,
    // A plan takes the place of none, or of one that ends earlier.
    `INSERT INTO entitlements (person_id, plan, state, product, next_product, store, sandbox, ends_at, grace_ends_at,
       founder, checked_at, customer_id)
     SELECT ?1, plan, state, product, next_product, store, sandbox, ends_at, grace_ends_at, founder, checked_at,
       coalesce(customer_id, ?2)
     FROM entitlements WHERE person_id = ?2 AND ${STILL_JOINS}
     ON CONFLICT (person_id) DO UPDATE SET plan = excluded.plan, state = excluded.state, product = excluded.product,
       next_product = excluded.next_product, store = excluded.store, sandbox = excluded.sandbox, ends_at = excluded.ends_at,
       grace_ends_at = excluded.grace_ends_at, founder = excluded.founder, checked_at = excluded.checked_at,
       customer_id = excluded.customer_id
     WHERE excluded.plan = 'pro'
       AND (entitlements.plan <> 'pro' OR coalesce(excluded.ends_at, '9999') > coalesce(entitlements.ends_at, '9999'))`,
  ].map((sql) => db.prepare(sql).bind(to, from, sub, token)),
];

/**
 * A phone that changes from one Apple ID to another takes along how many free tries it has used, or signing in with a
 * second one would start them again. ?1 who it is now, ?2 who it was, ?3 its token.
 */
const keepTries = (db: D1Database, to: string, from: string, token: string) =>
  db
    .prepare(
      `INSERT INTO usage (person_id, what, period, used)
       SELECT ?1, what, period, used FROM usage
       WHERE person_id = ?2 AND period = 'taste' AND EXISTS (SELECT 1 FROM devices WHERE token_hash = ?3 AND person_id = ?1)
       ON CONFLICT (person_id, what, period) DO UPDATE SET used = max(usage.used, excluded.used)`,
    )
    .bind(to, from, token);

/** The phone ?1, while it is still as the old server left it: moved from the person ?2 to who has the Apple ID ?3. */
const MOVED = `devices d WHERE d.id = ?1 AND d.token_hash = ?4 AND d.person_id = ?2 AND d.account_id <> d.person_id
  AND EXISTS (SELECT 1 FROM people WHERE id = d.account_id AND apple_sub = ?3)`;
/**
 * The number of the phone's last move, -1 before the first. Each move gets its own, so no copy ever replaces another.
 * Migration 0006 counts the rows instead. Both give the same number only while no row between is missing, which
 * LEFT_BY_OTHERS in services/deletion/person.ts sees to.
 */
const LAST_MOVE = `(SELECT coalesce(max(CAST(substr(x.id, length(?1) + CASE WHEN x.id < ?1 || ':left;' THEN 7 ELSE 9 END) AS INTEGER)), -1)
  FROM devices x WHERE x.id >= ?1 || ':left:' AND x.id < ?1 || ':parked;')`;

/**
 * The old server moved this phone to somebody else, and did not say when. So nobody can tell who wrote what is in the
 * old table for it, except where the first person has the same id from then or later. Those go to a row of the first
 * person, and all others are parked on a row of nobody. The rule and its reason are in docs/SCHEMA.md, section 7.
 * Migration 0006 does the same for the phones that had moved by then.
 */
const leaveEntries = (db: D1Database, device: string, first: string, sub: string, token: string): D1PreparedStatement[] =>
  [
    `INSERT INTO devices (id, token_hash, account_id, created_at, person_id, seen_at)
     SELECT ?1 || ':left:' || (${LAST_MOVE} + 1), 'left:' || ?1 || ':' || (${LAST_MOVE} + 1),
       (SELECT id FROM accounts WHERE id = ?2), d.created_at, ?2, d.seen_at FROM ${MOVED}`,
    // The row above has the number of this move already.
    `INSERT INTO devices (id, token_hash, created_at, seen_at)
     SELECT ?1 || ':parked:' || ${LAST_MOVE}, 'parked:' || ?1 || ':' || ${LAST_MOVE}, d.created_at, d.seen_at
     FROM ${MOVED}`,
    `UPDATE entries SET device_id = ?1 || CASE
       WHEN EXISTS (SELECT 1 FROM records r WHERE r.person_id = ?2 AND r.id = entries.id AND r.edited_at >= entries.updated_at)
       THEN ':left:' ELSE ':parked:' END || ${LAST_MOVE}
     WHERE device_id = ?1 AND EXISTS (SELECT 1 FROM ${MOVED})`,
  ].map((sql) => db.prepare(sql).bind(device, first, sub, token));

/** A try fails only when another call for the same phone or person was first. This often in a row is something else. */
const TRIES = 20;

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
 *
 * It goes by the token and not by the phone's row: another sign-in at the same moment can give the token a new row, and
 * then this one goes on from there. So of two at once both count, and the later one has the phone. Null means that the
 * token has ended, and only then: the phone was signed out, or the account deleted. Then nothing is written.
 * `already`: the old server made the change. The row is the second person's from now on, and what is on it from before
 * is put away.
 */
export async function signIn(
  db: D1Database,
  tokenHash: string,
  who: { sub: string; name: string | null },
  now: string,
  already = false,
): Promise<Caller | null> {
  for (let i = 0; i < TRIES; i++) {
    const done = await trySignIn(db, tokenHash, who, now, already);
    if (done !== 'again') return done;
  }
  // Better no answer than somebody else's log.
  throw new Error('The tables disagree about an Apple ID');
}

/** `again`: another call was first since the read, and the phone is as that call left it. */
async function trySignIn(
  db: D1Database,
  tokenHash: string,
  who: { sub: string; name: string | null },
  now: string,
  already: boolean,
): Promise<Caller | null | 'again'> {
  const phone = await db
    .prepare(
      `SELECT d.id, d.person_id, d.account_id, p.adult, p.apple_sub
       FROM devices d LEFT JOIN people p ON p.id = d.person_id WHERE d.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<{ id: string; person_id: string | null; account_id: string | null; adult: number | null; apple_sub: string | null }>();
  if (!phone) return null;
  const from = phone.person_id;
  // Another call has put the move of the old server right by now, and may even have signed in somebody else since.
  if (already && from && (phone.account_id === null || phone.account_id === from))
    return { device: phone.id, person: from, signedIn: phone.apple_sub !== null };
  const known = await db
    .prepare('SELECT id FROM accounts WHERE apple_sub = ?1 UNION SELECT id FROM people WHERE apple_sub = ?1 LIMIT 1')
    .bind(who.sub)
    .first<{ id: string }>();
  const nameless = from !== null && phone.apple_sub === null;
  const person = known?.id ?? (nameless ? from : crypto.randomUUID());
  const other = from !== null && from !== person ? from : null;
  const joins = nameless ? other : null;
  const leaves = !nameless && !already ? other : null;
  const wasElse = !nameless && already ? other : null;
  const device = leaves ? crypto.randomUUID() : phone.id;
  // Or a sign-in that is refused, or that starts again, would leave a person with an Apple ID and no phone.
  const asRead = 'EXISTS (SELECT 1 FROM devices WHERE token_hash = ?5 AND id = ?6 AND person_id IS ?7)';
  const done = await db.batch([
    db
      .prepare(
        `INSERT INTO accounts (id, apple_sub, name, created_at)
         SELECT ?1, ?2, ?3, ?4 WHERE ${asRead}
         ON CONFLICT (apple_sub) DO UPDATE SET name = coalesce(excluded.name, accounts.name) WHERE accounts.id = excluded.id
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(person, who.sub, who.name, now, tokenHash, phone.id, from),
    // From the row above, because another sign-in may have given this Apple ID to a new person at the same moment.
    db
      .prepare(
        `INSERT INTO people (id, apple_sub, name, adult, created_at, seen_at)
         SELECT id, apple_sub, name, ?3, ?4, ?4 FROM accounts
         WHERE id = ?1 AND apple_sub = ?2 AND ${asRead}
         ON CONFLICT (id) DO UPDATE SET apple_sub = excluded.apple_sub, name = coalesce(excluded.name, people.name),
           adult = coalesce(people.adult, excluded.adult), seen_at = excluded.seen_at
         WHERE people.apple_sub IS NULL OR people.apple_sub = excluded.apple_sub`,
      )
      .bind(person, who.sub, phone.adult, now, tokenHash, phone.id, from),
    ...(joins
      ? [
          ...forgetRefused(db, joins),
          db
            .prepare(
              `INSERT INTO consents (person_id, kind, granted, at, wording)
               SELECT ?1, kind, granted, at, wording FROM consents
               WHERE person_id = ?2 AND granted = 1 AND ${STILL_JOINS}
               ${LATER_ANSWER}`,
            )
            .bind(person, joins, who.sub, tokenHash),
          ...moveRecords(db, person, joins, who.sub, tokenHash),
          ...movePurchases(db, person, joins, who.sub, tokenHash, now),
        ]
      : []),
    ...(wasElse ? leaveEntries(db, device, wasElse, who.sub, tokenHash) : []),
    ...(leaves
      ? [
          // No token hashes to this, so nobody can call as the old row any more. The token may have ended or moved since
          // it was read, so it is taken from the old row only while it is there, and the new row gets it only if this
          // took it.
          db
            .prepare(
              `UPDATE devices SET token_hash = 'left:' || id || ':' || ?5, person_id = ?1, account_id = ?1
               WHERE id = ?2 AND token_hash = ?6 AND EXISTS (SELECT 1 FROM people WHERE id = ?3 AND apple_sub = ?4)`,
            )
            .bind(leaves, phone.id, person, who.sub, device, tokenHash),
          db
            .prepare(
              `INSERT INTO devices (id, token_hash, created_at, person_id, account_id, seen_at)
               SELECT ?1, ?2, ?3, id, id, ?3 FROM people WHERE id = ?4 AND apple_sub = ?5
                 AND EXISTS (SELECT 1 FROM devices WHERE id = ?6 AND token_hash = 'left:' || ?6 || ':' || ?1)`,
            )
            .bind(device, tokenHash, now, person, who.sub, phone.id),
          keepTries(db, person, leaves, tokenHash),
        ]
      : joins
        ? [
            db
              .prepare(`UPDATE devices SET person_id = ?1, account_id = ?1 WHERE token_hash = ?4 AND ${STILL_JOINS}`)
              .bind(person, joins, who.sub, tokenHash),
            db
              .prepare(
                'DELETE FROM people WHERE id = ?1 AND apple_sub IS NULL AND NOT EXISTS (SELECT 1 FROM devices WHERE person_id = ?1)',
              )
              .bind(joins),
          ]
        : [
            // Only as it was read: since then the phone may have become somebody else's.
            db
              .prepare(
                `UPDATE devices SET person_id = ?1, account_id = ?1
                 WHERE token_hash = ?2 AND person_id IS ?4 AND EXISTS (SELECT 1 FROM people WHERE id = ?1 AND apple_sub = ?3)`,
              )
              .bind(person, tokenHash, who.sub, from),
          ]),
    ...forgetRefused(db, person),
    db
      .prepare(
        `SELECT d.id FROM devices d JOIN people p ON p.id = d.person_id
         WHERE d.token_hash = ?1 AND p.id = ?2 AND p.apple_sub = ?3`,
      )
      .bind(tokenHash, person, who.sub),
  ]);
  const row = done.at(-1)?.results[0]?.id;
  return typeof row === 'string' ? { device: row, person, signedIn: true } : 'again';
}
