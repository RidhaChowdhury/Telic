import type { z } from 'zod';

import { ConsentPut, type Me } from '../../src/contracts/api/payloads';
import { ConsentKind } from '../../src/contracts/consent';
import { KINDS, RECORDS } from '../../src/contracts/records';
import { clampEdit } from '../../src/contracts/sync';

import { LATER_ANSWER, PHONES, type Caller, type D1Database, type D1PreparedStatement } from './d1';
import { json, parseJson, refuse } from './http';

/** {"water":"food","session":"training",...}, from the contract, for SQL. */
const YES_FOR = JSON.stringify(Object.fromEntries(KINDS.map((k) => [k, RECORDS[k].consent])));
const REFUSED = `SELECT m.key FROM json_each(?2) m JOIN consents c ON c.kind = m.value WHERE c.person_id = ?1 AND c.granted = 0`;

/**
 * Removes what the server holds of every kind this person has said no to, from all their phones. `records` has the
 * copy migration 0002 made. The rows go outright: marked as deleted, they would delete the copies on other phones.
 */
export const forgetRefused = (db: D1Database, person: string): D1PreparedStatement[] => [
  db.prepare(`DELETE FROM entries WHERE device_id IN (${PHONES}) AND kind IN (${REFUSED})`).bind(person, YES_FOR),
  db.prepare(`DELETE FROM records WHERE person_id = ?1 AND kind IN (${REFUSED})`).bind(person, YES_FOR),
];

export const hasYes = async (db: D1Database, person: string, kind: ConsentKind) =>
  (await db
    .prepare('SELECT 1 AS yes FROM consents WHERE person_id = ? AND kind = ? AND granted = 1')
    .bind(person, kind)
    .first()) !== null;

export async function putConsents(db: D1Database, text: string, who: Caller, now: string): Promise<Response> {
  const parsed = parseJson(text);
  if (!parsed.ok) return refuse('bad_request', 'Not JSON');
  const put = ConsentPut.safeParse(parsed.value);
  if (!put.success)
    return refuse('bad_request', 'Not a list of answers', { field: put.error.issues[0]?.path.map(String).join('.') });
  await db.batch([
    ...put.data.consents.map((c) =>
      db
        .prepare(`INSERT INTO consents (person_id, kind, granted, at, wording) VALUES (?, ?, ?, ?, ?) ${LATER_ANSWER}`)
        // A phone whose clock runs ahead must not give a yes that no later no can take back.
        .bind(who.person, c.kind, c.granted ? 1 : 0, clampEdit(c.at, now), c.wording),
    ),
    ...forgetRefused(db, who.person),
  ]);
  return getMe(db, who);
}

export async function getMe(db: D1Database, who: Caller): Promise<Response> {
  const [person, answers] = await db.batch([
    db.prepare('SELECT apple_sub IS NOT NULL AS signed_in FROM people WHERE id = ?').bind(who.person),
    db.prepare('SELECT kind, granted, at, wording FROM consents WHERE person_id = ? ORDER BY kind').bind(who.person),
  ]);
  const none = { limit: 0, used: 0, resetsAt: null };
  // Nobody can pay and there is no coach yet (S6-03, S7-01), so this is the true answer for everyone.
  const me: z.infer<typeof Me> = {
    plan: 'free',
    state: 'none',
    productId: null,
    founder: false,
    nextProductId: null,
    renewsAt: null,
    endsAt: null,
    graceEndsAt: null,
    checkedAt: null,
    signedIn: person?.results[0]?.signed_in === 1,
    coach: { enabled: false, cap: none },
    photos: none,
    ai: { tier: 'full', lighterUntil: null },
    consents: (answers?.results ?? []).flatMap((r) => {
      const kind = ConsentKind.safeParse(r.kind);
      return kind.success ? [{ kind: kind.data, granted: r.granted === 1, at: String(r.at), wording: String(r.wording) }] : [];
    }),
  };
  return json(me);
}
