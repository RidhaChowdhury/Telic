import type { D1Database } from '../../d1';
import { refuse } from '../../http';
import { NotSetUp, Unanswered, type EnvWithKeys } from '../deletion/outside';

import { lookUp } from './revenuecat';
import {
  better,
  dailyOf,
  dayOf,
  isDue,
  isFounder,
  limitsOf,
  nextDay,
  NOTHING,
  tasteOf,
  worthNow,
  type Standing,
  type What,
} from './rules';

/** Settings and secrets of the plan. Every one may be missing, and then what needs it is refused. */
export type PlanEnv = EnvWithKeys & { PLAN_LIMITS?: string; COACH_ON?: string };

/** The stored answer about a person. */
export type Stored = Standing & {
  founder: boolean;
  nextProduct: string | null;
  checkedAt: string;
  customerId: string | null;
};

/**
 * The ids of one person that are asked about: theirs, the one they paid under, and their newest old ones. This many at a
 * time, and no further once one of them shows a plan.
 */
const AT_ONCE = 6;
const MOST_IDS = 30;
/** How often a person without a plan and without a free try makes us ask again. */
const AGAIN_MS = 60_000;

const stored = async (db: D1Database, person: string): Promise<Stored | null> => {
  const row = await db
    .prepare(
      `SELECT plan, state, product, next_product AS nextProduct, sandbox, ends_at AS endsAt, grace_ends_at AS graceEndsAt,
         founder, checked_at AS checkedAt, customer_id AS customerId FROM entitlements WHERE person_id = ?`,
    )
    .bind(person)
    .first<Omit<Stored, 'sandbox' | 'founder' | 'boughtAt'> & { sandbox: number; founder: number }>();
  return row && { ...row, sandbox: row.sandbox === 1, founder: row.founder === 1, boughtAt: null };
};

/** A person who joined an account while something of theirs was on its way goes on there. */
const ownerOf = async (db: D1Database, person: string) =>
  (await db.prepare('SELECT person_id AS id FROM purchase_ids WHERE customer_id = ?').bind(person).first<{ id: string }>())?.id ??
  person;

/**
 * Asks RevenueCat about this person and keeps what it says. `named`: ids of theirs that a message was about. When one id
 * does not answer and no other shows a plan, nothing is written: half an answer may not take a plan away. Says whose plan
 * it is now, which is the account when the person signed in during the question.
 */
export async function refresh(env: PlanEnv, person: string, now: string, named: readonly string[] = []): Promise<string> {
  const key = env.REVENUECAT_SECRET_KEY;
  if (!key) throw new NotSetUp('the key of RevenueCat');
  const before = await stored(env.DB, person);
  const older = await env.DB.prepare('SELECT customer_id AS id FROM purchase_ids WHERE person_id = ? ORDER BY added_at DESC')
    .bind(person)
    .all<{ id: string }>();
  const ids = [...new Set([...named, before?.customerId, person, ...older.results.map((r) => r.id)])]
    .filter((id): id is string => typeof id === 'string')
    .slice(0, MOST_IDS);
  // When RevenueCat is asked, not when the request came in: a request that was first may well ask last.
  const askedAt = new Date().toISOString();
  let is: Standing = NOTHING;
  let under: string | null = before?.customerId ?? null;
  let failed: PromiseRejectedResult | undefined;
  for (let from = 0; from < ids.length && is.plan !== 'pro'; from += AT_ONCE) {
    const some = ids.slice(from, from + AT_ONCE);
    const answers = await Promise.allSettled(some.map((id) => lookUp(key, id, now)));
    answers.forEach((answer, i) => {
      if (answer.status === 'rejected') failed ??= answer;
      else if (better(is, answer.value)) {
        is = answer.value;
        under = some[i] ?? null;
      }
    });
  }
  if (failed && is.plan !== 'pro') throw failed.reason;
  // There was a plan and now there is no trace of one.
  if (is.state === 'none' && before && before.state !== 'none') {
    const ended = before.endsAt && before.endsAt < now ? before.endsAt : now;
    is = { ...NOTHING, state: 'expired', product: before.product, endsAt: ended };
  }
  const founder = isFounder(is, before, limitsOf(env.PLAN_LIMITS).foundingEndsAt);
  // Of two questions under way, the one asked later counts.
  await env.DB.prepare(
    `INSERT INTO entitlements
       (person_id, plan, state, product, store, sandbox, ends_at, grace_ends_at, founder, checked_at, customer_id)
     SELECT ?1, ?2, ?3, ?4, 'app_store', ?5, ?6, ?7, ?8, ?9, ?10 WHERE EXISTS (SELECT 1 FROM people WHERE id = ?1)
     ON CONFLICT (person_id) DO UPDATE SET plan = excluded.plan, state = excluded.state, product = excluded.product,
       next_product = CASE WHEN excluded.plan = 'pro' AND excluded.product IS NOT entitlements.next_product
         THEN entitlements.next_product END,
       store = excluded.store, sandbox = excluded.sandbox, ends_at = excluded.ends_at, grace_ends_at = excluded.grace_ends_at,
       founder = excluded.founder, checked_at = excluded.checked_at, customer_id = excluded.customer_id
     WHERE excluded.checked_at >= entitlements.checked_at`,
  )
    .bind(person, is.plan, is.state, is.product, is.sandbox ? 1 : 0, is.endsAt, is.graceEndsAt, founder ? 1 : 0, askedAt, under)
    .run();
  // Signed in while we asked: the line above found nobody, or the join has moved on without this answer.
  const owner = await ownerOf(env.DB, person);
  return owner === person ? person : refresh(env, owner, now, [person, ...named]);
}

/** A question whose failure leaves the last answer standing. The log gets the name of what failed, and nothing else. */
async function tryAgain(env: PlanEnv, person: string, now: string): Promise<string> {
  try {
    return await refresh(env, person, now);
  } catch (e) {
    if (!(e instanceof Unanswered || e instanceof NotSetUp)) throw e;
    console.error(e.name);
    return person;
  }
}

/**
 * The plan of a person as it counts now, null when nothing was ever heard of them. A plan that has reached its end, or an
 * answer a day old, is asked about first. `doubt`: they are about to be refused, so somebody without a plan is asked too.
 */
export async function planOf(env: PlanEnv, person: string, now: string, doubt = false): Promise<Stored | null> {
  let row = await stored(env.DB, person);
  const unsure = doubt && row?.plan !== 'pro' && (!row || Date.parse(now) - Date.parse(row.checkedAt) >= AGAIN_MS);
  if (unsure || (row && isDue(row, now))) {
    row = await stored(env.DB, await tryAgain(env, person, now));
  }
  return row && worthNow(row, now);
}

/** An answer that has not ended after this long never will: the Worker was stopped in the middle of it. */
const HELD_MS = 10 * 60_000;
/** Turn and photo ids are kept this long (docs/SCHEMA.md). */
const KEPT_MS = 7 * 86_400_000;
/** The same message sent again within this time gets the same answer (docs/API_SPEC.md). */
const SAME_ANSWER_MS = 86_400_000;

const ago = (now: string, ms: number) => new Date(Date.parse(now) - ms).toISOString();

/** In `counted`: taken and not yet answered, from the free tries or from today, and answered. */
const idsOf = ({ what, id }: Pick<Try, 'what' | 'id'>) =>
  [`held:taste:${what}:${id}`, `held:day:${what}:${id}`, `${what}:${id}`] as const;

/** What was taken for answers that never ended goes back. Of one person, or of everybody when `person` is null. */
async function giveBack(db: D1Database, person: string | null, takenBefore: string): Promise<void> {
  const lost = `at < ?1 AND id LIKE 'held:%'${person === null ? '' : ' AND person_id = ?2'}`;
  const args = person === null ? [takenBefore] : [takenBefore, person];
  const any = await db
    .prepare(`SELECT 1 AS yes FROM counted WHERE ${lost} LIMIT 1`)
    .bind(...args)
    .first();
  if (!any) return;
  await db.batch([
    db
      .prepare(
        `UPDATE usage SET used = max(0, used - (
           SELECT count(*) FROM counted c WHERE c.person_id = usage.person_id AND c.at < ?1
             AND c.id LIKE CASE usage.period WHEN 'taste' THEN 'held:taste:' ELSE 'held:day:' END || usage.what || ':%'
             AND (usage.period = 'taste' OR usage.period = substr(c.at, 1, 10))))
         WHERE person_id IN (SELECT person_id FROM counted WHERE ${lost})`,
      )
      .bind(...args),
    db.prepare(`DELETE FROM counted WHERE ${lost}`).bind(...args),
  ]);
}

async function usedOf(db: D1Database, person: string, what: What, period: string, now: string): Promise<number> {
  await giveBack(db, person, ago(now, HELD_MS));
  const row = await db
    .prepare('SELECT used FROM usage WHERE person_id = ? AND what = ? AND period = ?')
    .bind(person, what, period)
    .first<{ used: number }>();
  return row?.used ?? 0;
}

/**
 * Is this a message or a photo that has its try already: answered not long ago, or being answered? Sent again, because
 * the answer was lost on the way, it may not be refused for the try it used itself.
 */
async function hasItsTry(db: D1Database, person: string, what: What, id: string, now: string): Promise<boolean> {
  const [taste, day, done] = idsOf({ what, id });
  const row = await db
    .prepare('SELECT 1 AS yes FROM counted WHERE person_id = ? AND ((id = ? AND at > ?) OR (id IN (?, ?) AND at > ?))')
    .bind(person, done, ago(now, SAME_ANSWER_MS), taste, day, ago(now, HELD_MS))
    .first();
  return row !== null;
}

/** What is used and what there is: free tries, which never come back, or today's cap of who pays. */
export async function capOf(env: PlanEnv, person: string, what: What, now: string, pro: boolean) {
  const limits = limitsOf(env.PLAN_LIMITS);
  const limit = pro ? dailyOf(limits, what) : tasteOf(limits, what);
  const used = await usedOf(env.DB, person, what, pro ? dayOf(now) : 'taste', now);
  return { limit, used: Math.min(used, limit), resetsAt: pro ? nextDay(now) : null };
}

/**
 * Null when a paid part is open to this person, or the refusal. Nothing of what the app says about itself is read. `id`:
 * the turn or photo that was sent. One that has its try goes through, and the route then asks no model again (`takeTry`).
 */
export async function refusalOf(env: PlanEnv, person: string, what: What, now: string, id?: string): Promise<Response | null> {
  if (id !== undefined && (await hasItsTry(env.DB, person, what, id, now))) return null;
  const limits = limitsOf(env.PLAN_LIMITS);
  let pro = (await planOf(env, person, now))?.plan === 'pro';
  if (!pro && (await usedOf(env.DB, person, what, 'taste', now)) >= tasteOf(limits, what)) {
    pro = (await planOf(env, person, now, true))?.plan === 'pro';
    if (!pro) return refuse('plan_required', 'No plan, and no free try left');
  }
  const spent = await env.DB.prepare('SELECT micro_usd FROM spend_days WHERE day = ?')
    .bind(dayOf(now))
    .first<{ micro_usd: number }>();
  if ((spent?.micro_usd ?? 0) >= limits.stopADayMicroUsd) return refuse('resting', 'The daily spending limit');
  if (!pro) return null;
  const { limit, used, resetsAt } = await capOf(env, person, what, now, true);
  if (limit === 0) return refuse('resting', 'No daily limit is set');
  if (used < limit) return null;
  return refuse('cap_reached', 'The cap of today is used up', resetsAt ? { resetsAt } : {});
}

/** One answer. `id` is the turn or the photo, as the phone named it: sent again, it is the same one. */
export interface Try {
  readonly person: string;
  readonly what: What;
  readonly id: string;
  readonly now: string;
}
export type Outcome = 'answered' | 'refused' | 'failed' | 'safety';
/**
 * `taken`: it is this call's to answer, and `countAnswer` must be told how it ended. `running` and `answered`: the same id
 * has its try already, so no model may be asked for it and nothing is to be counted. `none`: nothing is left.
 */
export type Taken = 'taken' | 'running' | 'answered' | 'none';

/** Takes one before the model is asked, so two calls at once cannot both have the last one, nor both answer one id. */
export async function takeTry(env: PlanEnv, one: Try): Promise<Taken> {
  const person = await ownerOf(env.DB, one.person);
  const pro = (await planOf(env, person, one.now))?.plan === 'pro';
  const limits = limitsOf(env.PLAN_LIMITS);
  const limit = pro ? dailyOf(limits, one.what) : tasteOf(limits, one.what);
  await giveBack(env.DB, person, ago(one.now, HELD_MS));
  const [taste, day, done] = idsOf(one);
  const has = 'SELECT 1 FROM counted WHERE person_id = ?1 AND id IN (?4, ?5, ?6)';
  const mine = env.DB.prepare('SELECT id FROM counted WHERE person_id = ? AND id IN (?, ?, ?)').bind(person, taste, day, done);
  // One transaction: what was there before is read with the taking.
  const [before, , , after] = await env.DB.batch<{ id: string }>([
    mine,
    env.DB.prepare(
      `INSERT INTO usage (person_id, what, period, used)
       SELECT ?1, ?2, ?3, 1 WHERE ?7 > 0 AND NOT EXISTS (${has})
       ON CONFLICT (person_id, what, period) DO UPDATE SET used = used + 1 WHERE used < ?7`,
    ).bind(person, one.what, pro ? dayOf(one.now) : 'taste', taste, day, done, limit),
    // Only when the line above took one.
    env.DB.prepare('INSERT INTO counted (person_id, id, at) SELECT ?1, ?2, ?3 WHERE changes() > 0').bind(
      person,
      pro ? day : taste,
      one.now,
    ),
    mine,
  ]);
  if (before?.results.some((r) => r.id === done)) return 'answered';
  if (before?.results.length) return 'running';
  return after?.results.length ? 'taken' : 'none';
}

/**
 * An answer has ended. Only one that was given costs something, once for each id. A refusal, a failure and the reviewed
 * help for pain, illness or a crisis cost nothing: what was taken for them goes back.
 */
export async function countAnswer(env: PlanEnv, answer: Try & { readonly outcome: Outcome }): Promise<void> {
  const db = env.DB;
  const person = await ownerOf(db, answer.person);
  const [taste, day, done] = idsOf(answer);
  const release = db.prepare('DELETE FROM counted WHERE person_id = ? AND id IN (?, ?)').bind(person, taste, day);
  const old = ago(answer.now, KEPT_MS);
  // Nothing old goes without what it took.
  await giveBack(db, null, old);
  const forget = db.prepare('DELETE FROM counted WHERE at < ?').bind(old);
  if (answer.outcome !== 'answered') {
    const back = (held: string, period: string) =>
      db
        .prepare(
          `UPDATE usage SET used = max(0, used - 1) WHERE person_id = ?1 AND what = ?2
             AND period = (SELECT ${period} FROM counted WHERE person_id = ?1 AND id = ?3)`,
        )
        .bind(person, answer.what, held);
    await db.batch([back(taste, "'taste'"), back(day, 'substr(at, 1, 10)'), release, forget]);
    return;
  }
  const pro = (await planOf(env, person, answer.now))?.plan === 'pro';
  await db.batch([
    // Nothing when it was taken before the answer, or counted already.
    db
      .prepare(
        `INSERT INTO usage (person_id, what, period, used)
         SELECT ?1, ?2, ?3, 1 WHERE NOT EXISTS (SELECT 1 FROM counted WHERE person_id = ?1 AND id IN (?4, ?5, ?6))
         ON CONFLICT (person_id, what, period) DO UPDATE SET used = used + 1`,
      )
      .bind(person, answer.what, pro ? dayOf(answer.now) : 'taste', taste, day, done),
    db.prepare('INSERT OR IGNORE INTO counted (person_id, id, at) VALUES (?, ?, ?)').bind(person, done, answer.now),
    release,
    forget,
  ]);
}
