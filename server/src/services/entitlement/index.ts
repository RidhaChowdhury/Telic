import { IDS_NOT_IN, type D1Database } from '../../d1';
import { refuse } from '../../http';
import { NotSetUp, Unanswered, type EnvWithKeys } from '../deletion/outside';
import { deleteCustomer } from '../deletion/purchases';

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

/** The ids of one person that are asked about: the one they paid under, theirs, and their newest old ones. */
const MOST_IDS = 30;
/** Cloudflare keeps no more connections open for one request. */
const AT_ONCE = 6;
/** All questions about one person together. The app gives up after 10 seconds, and there is more to do than ask. */
const WHOLE_MS = 6000;
/** How often it is asked again because a phone joined meanwhile. More than that in a few seconds is no person. */
const ROUNDS = 4;
/** How often a person without a plan and without a free try makes us ask again. */
const AGAIN_MS = 60_000;

const STORED = `SELECT plan, state, product, next_product AS nextProduct, sandbox, ends_at AS endsAt,
  grace_ends_at AS graceEndsAt, founder, checked_at AS checkedAt, customer_id AS customerId
  FROM entitlements WHERE person_id = ?1`;
type Row = Omit<Stored, 'sandbox' | 'founder' | 'boughtAt'> & { sandbox: number; founder: number };
const read = (row: Row | null | undefined): Stored | null =>
  row ? { ...row, sandbox: row.sandbox === 1, founder: row.founder === 1, boughtAt: null } : null;

/** A person who joined an account while something of theirs was on its way goes on there. */
const ownerOf = async (db: D1Database, person: string) =>
  (await db.prepare('SELECT person_id AS id FROM purchase_ids WHERE customer_id = ?').bind(person).first<{ id: string }>())?.id ??
  person;

/** The last answer about a person, or about the account they have joined since. */
async function lastAnswer(db: D1Database, person: string): Promise<Stored | null> {
  const row = await db.prepare(STORED).bind(person).first<Row>();
  if (row) return read(row);
  const owner = await ownerOf(db, person);
  return owner === person ? null : read(await db.prepare(STORED).bind(owner).first<Row>());
}

/**
 * The best that RevenueCat knows under these ids, and under which. The first `needed` of them are all asked about, the
 * rest only while no plan is found. Throws when an id did not answer that could change the outcome: half an answer may
 * not take a plan away.
 */
async function ask(key: string, ids: readonly string[], needed: number, before: Stored | null, now: string, enough: AbortSignal) {
  let is: Standing = NOTHING;
  let under: string | null = before?.customerId ?? null;
  const silent = new Map<string, unknown>();
  for (let from = 0; from < ids.length && (is.plan !== 'pro' || from < needed); from += AT_ONCE) {
    const some = ids.slice(from, from + AT_ONCE);
    const answers = await Promise.allSettled(some.map((id) => lookUp(key, id, now, enough)));
    answers.forEach((answer, i) => {
      const id = some[i] ?? '';
      if (answer.status === 'rejected') silent.set(id, answer.reason);
      else if (better(is, answer.value)) [is, under] = [answer.value, id];
    });
  }
  const [failed] = silent.values();
  // The plan we know of was found under an id that says nothing now, and what the others have is no better.
  const lesser = before && silent.has(before.customerId ?? '') && worthNow(before, now).plan === 'pro' && !better(before, is);
  if (silent.size > 0 && (is.plan !== 'pro' || lesser)) throw failed;
  return { is, under };
}

/**
 * Asks RevenueCat about this person and keeps what it says. `named`: ids of theirs that a message was about.
 *
 * A phone can join them while we ask, and bring a plan under an id we did not ask about. So an answer is stored only when
 * they have no id but the ones it is about, looked at in the same transaction. Otherwise all is asked again with the new
 * id, and also when it was this person who joined an account: the answer is then about the account. After `ROUNDS` of
 * that, or when `enough` time has passed, it throws, and the last answer stands.
 */
export async function refresh(
  env: PlanEnv,
  person: string,
  now: string,
  named: readonly string[] = [],
  enough = AbortSignal.timeout(WHOLE_MS),
): Promise<void> {
  const key = env.REVENUECAT_SECRET_KEY;
  if (!key) throw new NotSetUp('the key of RevenueCat');
  let about = person;
  for (let round = 0; round < ROUNDS; round += 1) {
    // In one transaction, so the last answer is the one that goes with these ids.
    const [last, older] = await env.DB.batch<Row & { id: string }>([
      env.DB.prepare(STORED).bind(about),
      env.DB.prepare('SELECT customer_id AS id FROM purchase_ids WHERE person_id = ? ORDER BY added_at DESC').bind(about),
    ]);
    const before = read(last?.results[0]);
    const joined = (older?.results ?? []).map((r) => r.id);
    const first = new Set([before?.customerId ?? about, ...named, person, about]);
    const ids = [...new Set([...first, ...joined])].slice(0, MOST_IDS);
    // When RevenueCat is asked, not when the request came in: a request that was first may well ask last.
    const askedAt = new Date().toISOString();
    const found = await ask(key, ids, first.size, before, now, enough);
    let { is } = found;
    // There was a plan and now there is no trace of one.
    if (is.state === 'none' && before && before.state !== 'none') {
      const ended = before.endsAt && before.endsAt < now ? before.endsAt : now;
      is = { ...NOTHING, state: 'expired', product: before.product, endsAt: ended };
    }
    const founder = isFounder(is, before, limitsOf(env.PLAN_LIMITS).foundingEndsAt);
    // Those over `MOST_IDS` too: a phone that joins now is the newest, and asking again would not reach them either.
    const known = JSON.stringify([...ids, ...joined]);
    const [since, , owner] = await env.DB.batch<{ id: string | null }>([
      env.DB.prepare(IDS_NOT_IN).bind(about, known),
      // Of two questions under way, the one asked later counts.
      env.DB.prepare(
        `INSERT INTO entitlements
           (person_id, plan, state, product, store, sandbox, ends_at, grace_ends_at, founder, checked_at, customer_id)
         SELECT ?1, ?3, ?4, ?5, 'app_store', ?6, ?7, ?8, ?9, ?10, ?11
         WHERE EXISTS (SELECT 1 FROM people WHERE id = ?1) AND NOT EXISTS (${IDS_NOT_IN})
         ON CONFLICT (person_id) DO UPDATE SET plan = excluded.plan, state = excluded.state, product = excluded.product,
           next_product = CASE WHEN excluded.plan = 'pro' AND excluded.product IS NOT entitlements.next_product
             THEN entitlements.next_product END,
           store = excluded.store, sandbox = excluded.sandbox, ends_at = excluded.ends_at,
           grace_ends_at = excluded.grace_ends_at, founder = excluded.founder, checked_at = excluded.checked_at,
           customer_id = excluded.customer_id
         WHERE excluded.checked_at >= entitlements.checked_at`,
      ).bind(
        about,
        known,
        is.plan,
        is.state,
        is.product,
        is.sandbox ? 1 : 0,
        is.endsAt,
        is.graceEndsAt,
        founder ? 1 : 0,
        askedAt,
        found.under,
      ),
      env.DB.prepare(
        `SELECT coalesce((SELECT person_id FROM purchase_ids WHERE customer_id = ?1), (SELECT id FROM people WHERE id = ?1)) AS id`,
      ).bind(about),
    ]);
    const whose = owner?.results[0]?.id;
    if (!whose) {
      // Deleted while we asked, and asking makes a customer of whoever is not there.
      await Promise.allSettled(ids.map((id) => deleteCustomer(env, id)));
      return;
    }
    if (whose === about && !since?.results.length) return;
    about = whose;
  }
  throw new Unanswered('RevenueCat');
}

/** A question whose failure leaves the last answer standing. The log gets the name of what failed, and nothing else. */
async function tryAgain(env: PlanEnv, person: string, now: string, enough?: AbortSignal): Promise<void> {
  try {
    await refresh(env, person, now, [], enough);
  } catch (e) {
    if (!(e instanceof Unanswered || e instanceof NotSetUp)) throw e;
    console.error(e.name);
  }
}

/**
 * The plan of a person as it counts now, null when nothing was ever heard of them. A plan that has reached its end, or an
 * answer a day old, is asked about first. `doubt`: they are about to be refused, so somebody without a plan is asked too.
 */
export async function planOf(
  env: PlanEnv,
  person: string,
  now: string,
  doubt = false,
  enough?: AbortSignal,
): Promise<Stored | null> {
  let row = await lastAnswer(env.DB, person);
  const unsure = doubt && row?.plan !== 'pro' && (!row || Date.parse(now) - Date.parse(row.checkedAt) >= AGAIN_MS);
  if (unsure || (row && isDue(row, now))) {
    await tryAgain(env, person, now, enough);
    row = await lastAnswer(env.DB, person);
  }
  return row && worthNow(row, now);
}

/** For the steps after `refusalOf`, which has asked if there was a reason to. Asking again would only hold up the answer. */
async function paysNow(db: D1Database, person: string, now: string): Promise<boolean> {
  const row = await lastAnswer(db, person);
  return row !== null && worthNow(row, now).plan === 'pro';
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
  // For both times it may ask.
  const enough = AbortSignal.timeout(WHOLE_MS);
  let pro = (await planOf(env, person, now, false, enough))?.plan === 'pro';
  if (!pro && (await usedOf(env.DB, person, what, 'taste', now)) >= tasteOf(limits, what)) {
    pro = (await planOf(env, person, now, true, enough))?.plan === 'pro';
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

/**
 * Takes one before the model is asked, so two calls at once cannot both have the last one, nor both answer one id. The
 * `now` it is given names this run: `countAnswer` wants it back as `takenAt`.
 */
export async function takeTry(env: PlanEnv, one: Try): Promise<Taken> {
  const person = await ownerOf(env.DB, one.person);
  const pro = await paysNow(env.DB, person, one.now);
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
 *
 * `takenAt`: the `now` that `takeTry` said `taken` to, null when nothing was taken. A run that was given up after ten
 * minutes may still end, when the same id has been taken again. It gives back only what it took itself.
 */
export async function countAnswer(
  env: PlanEnv,
  answer: Try & { readonly outcome: Outcome; readonly takenAt: string | null },
): Promise<void> {
  const db = env.DB;
  const person = await ownerOf(db, answer.person);
  const [taste, day, done] = idsOf(answer);
  const takenAt = answer.takenAt ?? null;
  const old = ago(answer.now, KEPT_MS);
  // Nothing old goes without what it took.
  await giveBack(db, null, old);
  const forget = db.prepare('DELETE FROM counted WHERE at < ?').bind(old);
  if (answer.outcome !== 'answered') {
    const back = (held: string, period: string) =>
      db
        .prepare(
          `UPDATE usage SET used = max(0, used - 1) WHERE person_id = ?1 AND what = ?2
             AND period = (SELECT ${period} FROM counted WHERE person_id = ?1 AND id = ?3 AND at = ?4)`,
        )
        .bind(person, answer.what, held, takenAt);
    await db.batch([
      back(taste, "'taste'"),
      back(day, 'substr(at, 1, 10)'),
      db.prepare('DELETE FROM counted WHERE person_id = ? AND id IN (?, ?) AND at = ?').bind(person, taste, day, takenAt),
      forget,
    ]);
    return;
  }
  const pro = await paysNow(db, person, answer.now);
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
    // Whichever run it was: this id is paid for now.
    db.prepare('DELETE FROM counted WHERE person_id = ? AND id IN (?, ?)').bind(person, taste, day),
    forget,
  ]);
}
