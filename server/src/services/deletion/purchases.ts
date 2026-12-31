import { ask, NotSetUp, Unanswered, type EnvWithKeys } from './outside';

/**
 * Removes the customer at RevenueCat, who has our person's id there. One it does not know counts as removed. It is not
 * asked first who somebody is: that question makes the customer. https://www.revenuecat.com/docs/api-v1/customers
 */
export async function deleteCustomer(env: EnvWithKeys, person: string): Promise<void> {
  const { ok, status } = await ask('RevenueCat', `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(person)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}` },
  });
  if (!ok && status !== 404) throw new Unanswered('RevenueCat', status);
}

/**
 * Whom to remove there. Without our key nobody can be, and then it has to be refused, also for who never bought anything:
 * an app that talks to RevenueCat makes a customer long before a purchase. Somebody a walk made up is nobody's loss.
 */
export function customersOf(env: EnvWithKeys, ids: readonly string[], madeUp: boolean): readonly string[] {
  if (env.REVENUECAT_SECRET_KEY) return ids;
  if (madeUp) return [];
  throw new NotSetUp('the key of RevenueCat');
}
