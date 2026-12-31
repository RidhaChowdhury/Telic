import type { z } from 'zod';

import type { ConsentPut, Me } from '../../src/contracts/api/payloads';
import { ConsentKind } from '../../src/contracts/consent';
import { KINDS, RECORDS } from '../../src/contracts/records';
import { clampEdit } from '../../src/contracts/sync';

import { LATER_ANSWER, PHONES, type Caller, type D1Database, type D1PreparedStatement } from './d1';
import { json } from './http';
import { capOf, planOf, type PlanEnv } from './services/entitlement';

/** {"water":"food","session":"training",...}, from the contract, for SQL. */
const YES_FOR = JSON.stringify(Object.fromEntries(KINDS.map((k) => [k, RECORDS[k].consent])));
/** ?1 the person, ?2 YES_FOR: the kinds they have said no to. */
const REFUSED = `SELECT m.key FROM json_each(?2) m JOIN consents c ON c.kind = m.value WHERE c.person_id = ?1 AND c.granted = 0`;

/**
 * ?1 the person, ?2 YES_FOR. A change to the plan has whole records inside, and may have one of a refused kind.
 * What was already deleted has no body left, and stays: only that row can stop another phone from sending its copy back.
 */
const TO_FORGET = `person_id = ?1 AND body IS NOT NULL AND (kind IN (${REFUSED}) OR (kind = 'change' AND (
  EXISTS (SELECT 1 FROM json_each(records.body, '$.after') r WHERE r.value ->> 'kind' IN (${REFUSED}))
  OR EXISTS (SELECT 1 FROM json_each(records.body, '$.before') r WHERE r.value ->> 'kind' IN (${REFUSED})))))`;

/**
 * Removes what the server holds of every kind this person has said no to, from all their phones. The old table still
 * has what was sent before release 1. The rows go outright: marked as deleted, they would delete the copies on other phones.
 * What stays, until the account is deleted, is the empty row of each record the person had deleted before, and one number
 * for a kind, the highest version that went. Phones keep the versions they know, so what is written next has to start
 * above it. Or an old edit that was made from version 1 would pass for one made from the new version 1.
 */
export const forgetRefused = (db: D1Database, person: string): D1PreparedStatement[] => [
  db.prepare(`DELETE FROM entries WHERE device_id IN (${PHONES}) AND kind IN (${REFUSED})`).bind(person, YES_FOR),
  db
    .prepare(
      `INSERT INTO version_floors (person_id, kind, version)
       SELECT ?1, kind, max(version) FROM records WHERE ${TO_FORGET} GROUP BY kind
       ON CONFLICT (person_id, kind) DO UPDATE SET version = max(version_floors.version, excluded.version)`,
    )
    .bind(person, YES_FOR),
  db.prepare(`DELETE FROM records WHERE ${TO_FORGET}`).bind(person, YES_FOR),
];

export const hasYes = async (db: D1Database, person: string, kind: ConsentKind) =>
  (await db
    .prepare('SELECT 1 AS yes FROM consents WHERE person_id = ? AND kind = ? AND granted = 1')
    .bind(person, kind)
    .first()) !== null;

export async function putConsents(
  env: PlanEnv,
  { consents }: z.infer<typeof ConsentPut>,
  who: Caller,
  now: string,
): Promise<Response> {
  const db = env.DB;
  await db.batch([
    ...consents.map((c) =>
      db
        .prepare(`INSERT INTO consents (person_id, kind, granted, at, wording) VALUES (?, ?, ?, ?, ?) ${LATER_ANSWER}`)
        // A phone whose clock runs ahead must not give a yes that no later no can take back.
        .bind(who.person, c.kind, c.granted ? 1 : 0, clampEdit(c.at, now), c.wording),
    ),
    ...forgetRefused(db, who.person),
  ]);
  return getMe(env, who, now);
}

export async function getMe(env: PlanEnv, caller: Caller, now: string): Promise<Response> {
  // Before the rest is read: this may ask RevenueCat.
  const plan = await planOf(env, caller.person, now);
  // Signed in on this phone meanwhile: then all of it is about the account, as the plan is.
  const phone = await env.DB.prepare(
    `SELECT p.id AS person, p.apple_sub IS NOT NULL AS signed_in FROM devices d JOIN people p ON p.id = d.person_id WHERE d.id = ?`,
  )
    .bind(caller.device)
    .first<{ person: string; signed_in: number }>();
  const who = phone ? { ...caller, person: phone.person, signedIn: phone.signed_in === 1 } : caller;
  const pro = plan?.plan === 'pro';
  const { results } = await env.DB.prepare('SELECT kind, granted, at, wording FROM consents WHERE person_id = ? ORDER BY kind')
    .bind(who.person)
    .all<{ kind: string; granted: number; at: string; wording: string }>();
  const state = plan?.state ?? 'none';
  const me: z.infer<typeof Me> = {
    plan: plan?.plan ?? 'free',
    state,
    productId: plan?.product ?? null,
    founder: plan?.founder ?? false,
    nextProductId: plan?.nextProduct ?? null,
    renewsAt: state === 'active' ? (plan?.endsAt ?? null) : null,
    endsAt: state === 'cancelled' || state === 'expired' ? (plan?.endsAt ?? null) : null,
    graceEndsAt: state === 'billing_retry' ? (plan?.graceEndsAt ?? null) : null,
    checkedAt: plan?.checkedAt ?? null,
    signedIn: who.signedIn,
    coach: { enabled: env.COACH_ON === '1', cap: await capOf(env, who.person, 'coach', now, pro) },
    photos: await capOf(env, who.person, 'photo', now, pro),
    // The lighter model comes with the coach (S6-03).
    ai: { tier: 'full', lighterUntil: null },
    consents: results.flatMap((r) => {
      const kind = ConsentKind.safeParse(r.kind);
      return kind.success ? [{ kind: kind.data, granted: r.granted === 1, at: r.at, wording: r.wording }] : [];
    }),
  };
  return json(me);
}
