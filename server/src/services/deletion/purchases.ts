import { ask, NotSetUp, Unanswered, type EnvWithKeys } from './outside';

/**
 * Removes the customer at RevenueCat, who has our person's id there. One it does not know counts as removed. It is not
 * asked first who somebody is: that question makes the customer. https://www.revenuecat.com/docs/api-v1/customers
 */
export async function deleteCustomer(env: EnvWithKeys, person: string): Promise<void> {
  if (!env.REVENUECAT_SECRET_KEY) return;
  const { ok, status } = await ask('RevenueCat', `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(person)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}` },
  });
  if (!ok && status !== 404) throw new Unanswered('RevenueCat', status);
}

/** Without a key, who has never bought anything can still go: RevenueCat then has nothing of theirs. */
export function mustBeAbleToDelete(env: EnvWithKeys, bought: boolean): void {
  if (bought && !env.REVENUECAT_SECRET_KEY) throw new NotSetUp('the key of RevenueCat');
}
