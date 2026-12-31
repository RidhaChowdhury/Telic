import type { z } from 'zod';

import type { PlanOffer } from '../../../src/contracts/api/payloads';
import { getMe } from '../consents';
import { json } from '../http';
import type { Routes } from '../router';
import { capOf, refresh } from '../services/entitlement';
import { handle } from '../services/entitlement/hook';
import { limitsOf } from '../services/entitlement/rules';

/** By the server's clock: until when the price lock is on offer, and what is left of the free tries. Only reads. */
export const getPlan: NonNullable<Routes['GET /v1/plan']> = async ({ env, who, now }) => {
  const { foundingEndsAt } = limitsOf(env.PLAN_LIMITS);
  const left = async (what: 'coach' | 'photo') => {
    const { limit, used } = await capOf(env, who.person, what, now, false);
    return limit - used;
  };
  const offer: z.infer<typeof PlanOffer> = {
    foundingEndsAt: foundingEndsAt && now < foundingEndsAt ? foundingEndsAt : null,
    messagesLeft: await left('coach'),
    photosLeft: await left('photo'),
  };
  return json(offer);
};

/** Right after a purchase or a restore. When RevenueCat does not answer it says so, and the last answer stays. */
export const refreshPlan: NonNullable<Routes['POST /v1/plan/refresh']> = async ({ env, who, now }) => {
  const person = await refresh(env, who.person, now);
  // Signed in while we asked: the answer is about the account.
  return getMe(env, person === who.person ? who : { ...who, person, signedIn: true }, now);
};

/** The router has checked the secret. */
export const revenueCatHook: NonNullable<Routes['POST /v1/webhooks/revenuecat']> = async ({ env, body, now }) => {
  await handle(env, body, now);
  return json({ ok: true });
};
