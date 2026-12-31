import { ask, Unanswered } from '../deletion/outside';

import { standingOf, Subscriber, type Standing } from './rules';

/**
 * What RevenueCat knows under one id. It is sent the id and our key, and nothing else about anybody. One it has never
 * heard of it makes on the spot and answers with nothing bought. Throws when there is no good answer, also because `enough`
 * time has passed for all that is asked.
 */
export async function lookUp(key: string, id: string, now: string, enough: AbortSignal): Promise<Standing> {
  const answer = await ask('RevenueCat', `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: enough,
  });
  if (!answer.ok) throw new Unanswered('RevenueCat', answer.status);
  const said = Subscriber.safeParse(await answer.json().catch(() => null));
  if (!said.success) throw new Unanswered('RevenueCat', answer.status);
  return standingOf(said.data, now);
}
