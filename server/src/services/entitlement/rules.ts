import { z } from 'zod';

/** Who has paid and what is left, as rules over what RevenueCat says. Nothing here reads the database or asks anybody. */

export const PRODUCTS = ['pro_monthly', 'pro_yearly'] as const;
/** The one thing a product opens, at RevenueCat (docs/specs/paywall.md). */
const ENTITLEMENT = 'pro';
/** The last answer holds this long past the end when RevenueCat does not answer (docs/API_SPEC.md, section 6). */
export const HOLD_MS = 3 * 86_400_000;
/** An answer older than this is asked for again while it says Pro: a refund whose message was lost ends the plan. */
export const STALE_MS = 86_400_000;

export interface Standing {
  readonly plan: 'free' | 'pro';
  readonly state: 'none' | 'active' | 'cancelled' | 'billing_retry' | 'expired' | 'pending';
  readonly product: string | null;
  readonly sandbox: boolean;
  readonly endsAt: string | null;
  readonly graceEndsAt: string | null;
  /** When the time that is paid for now was bought. */
  readonly boughtAt: string | null;
}

export const NOTHING: Standing = {
  plan: 'free',
  state: 'none',
  product: null,
  sandbox: false,
  endsAt: null,
  graceEndsAt: null,
  boughtAt: null,
};

/** RevenueCat writes times without milliseconds, ours have them. */
const time = z
  .string()
  .refine((t) => Number.isFinite(Date.parse(t)))
  .transform((t) => new Date(t).toISOString())
  .nullish()
  .transform((t) => t ?? null);

/** GET /v1/subscribers, API version 1: https://www.revenuecat.com/docs/api-v1/customers. Only what is read. */
export const Subscriber = z.object({
  subscriber: z.object({
    entitlements: z.record(
      z.string(),
      z.object({ product_identifier: z.string(), expires_date: time, grace_period_expires_date: time, purchase_date: time }),
    ),
    subscriptions: z.record(
      z.string(),
      z.object({
        purchase_date: time,
        grace_period_expires_date: time,
        billing_issues_detected_at: time,
        unsubscribe_detected_at: time,
        refunded_at: time,
        is_sandbox: z.boolean().nullish(),
      }),
    ),
  }),
});

/** Times are ISO with milliseconds, so their text sorts as they do. */
export function standingOf({ subscriber }: z.infer<typeof Subscriber>, now: string): Standing {
  const held = subscriber.entitlements[ENTITLEMENT];
  if (!held) return NOTHING;
  const bought = subscriber.subscriptions[held.product_identifier];
  const ends = held.expires_date;
  const grace = held.grace_period_expires_date ?? bought?.grace_period_expires_date ?? null;
  const boughtAt = bought?.purchase_date ?? held.purchase_date;
  const is = { product: held.product_identifier, sandbox: bought?.is_sandbox === true, boughtAt, graceEndsAt: null };

  const refunded = bought?.refunded_at ?? null;
  if (refunded && (!boughtAt || refunded >= boughtAt)) return { ...is, plan: 'free', state: 'expired', endsAt: refunded };

  const paid = ends === null || ends > now;
  if (!paid && !(grace && grace > now)) return { ...is, plan: 'free', state: 'expired', endsAt: ends };
  if (!paid || bought?.billing_issues_detected_at)
    return { ...is, plan: 'pro', state: 'billing_retry', endsAt: ends, graceEndsAt: grace };
  return { ...is, plan: 'pro', state: bought?.unsubscribe_detected_at ? 'cancelled' : 'active', endsAt: ends };
}

/** Until when this plan is paid for, Apple's extra time included. Null: it has no end. */
const endOf = ({ endsAt, graceEndsAt }: Pick<Standing, 'endsAt' | 'graceEndsAt'>) =>
  graceEndsAt && (!endsAt || graceEndsAt > endsAt) ? graceEndsAt : endsAt;

const rank = (s: Standing) => (s.plan === 'pro' ? 2 : s.state === 'none' ? 0 : 1);
/** Of what is known under the ids of one person, what counts: a plan before none, then the later end. */
export const better = (a: Standing, b: Standing) =>
  rank(b) > rank(a) || (rank(b) === rank(a) && (endOf(b) ?? '9999') > (endOf(a) ?? '9999'));

const after = (now: string, since: string, ms: number) => Date.parse(now) - Date.parse(since) >= ms;

/** Is it time to ask again about somebody the server holds to be paid? */
export const isDue = (s: Standing & { checkedAt: string }, now: string) => {
  const end = endOf(s);
  return s.plan === 'pro' && ((end !== null && now >= end) || after(now, s.checkedAt, STALE_MS));
};

/** What the stored answer is worth now. Past the end it holds for 3 more days, and then it does not. */
export function worthNow<T extends Standing & { founder: boolean }>(s: T, now: string): T {
  const end = endOf(s);
  if (s.plan !== 'pro' || end === null || !after(now, end, HOLD_MS)) return s;
  return { ...s, plan: 'free', state: 'expired', founder: false, graceEndsAt: null };
}

/** Apple charges for the next year up to this long before the old one ends. */
const EARLY_MS = 86_400_000;

/**
 * Is what was bought then the plan we knew, or its renewal? The line is the moment the plan we knew was paid until, with
 * Apple's own grace time where we were told of one. Bought at that moment or before it: it goes on. A second later: it
 * had ended, and this is a new one. The 3 days in `worthNow` are for a RevenueCat that does not answer, and give nobody
 * more time. The other side: something bought since we last asked, and more than a day before that end, is no renewal
 * either. The plan we knew was refunded without a word to us.
 */
const carriesOn = (before: Standing & { checkedAt: string }, boughtAt: string | null) => {
  const end = endOf(before);
  if (boughtAt === null || end === null) return true;
  const renews = !before.endsAt || Date.parse(boughtAt) >= Date.parse(before.endsAt) - EARLY_MS;
  return boughtAt <= end && (boughtAt <= before.checkedAt || renews);
};

/**
 * Whether this is a founding member (docs/specs/paywall.md, section 5, point 8): the yearly plan, bought before the date,
 * and not ended since. The day it was first bought does not count, or a switch from monthly after the date would pass.
 */
export const isFounder = (
  is: Standing,
  before: (Standing & { founder: boolean; checkedAt: string }) | null,
  foundingEndsAt: string | null,
): boolean =>
  is.plan === 'pro' &&
  is.product === 'pro_yearly' &&
  ((before?.plan === 'pro' && before.founder && carriesOn(before, is.boughtAt)) ||
    (foundingEndsAt !== null && is.boughtAt !== null && is.boughtAt < foundingEndsAt));

/** A missing or broken number is 0, and 0 refuses. So a forgotten value costs nothing (docs/ENV_SETUP.md). */
const number = z.number().int().min(0).catch(0);
const Shape = z.object({
  tasteMessages: number,
  tastePhotos: number,
  messagesADay: number,
  photosADay: number,
  stopADayMicroUsd: number,
  foundingEndsAt: time.catch(null),
});
export type Limits = z.infer<typeof Shape>;

export function limitsOf(text: string | undefined): Limits {
  let said: unknown;
  try {
    said = JSON.parse(text ?? '');
  } catch {
    said = {};
  }
  return Shape.catch(Shape.parse({})).parse(said);
}

export type What = 'coach' | 'photo';
export const tasteOf = (l: Limits, what: What) => (what === 'coach' ? l.tasteMessages : l.tastePhotos);
export const dailyOf = (l: Limits, what: What) => (what === 'coach' ? l.messagesADay : l.photosADay);

/** The day a daily cap counts in, and when the next one starts. In UTC. */
export const dayOf = (now: string) => now.slice(0, 10);
export const nextDay = (now: string) => new Date(Date.parse(`${dayOf(now)}T00:00:00.000Z`) + 86_400_000).toISOString();
