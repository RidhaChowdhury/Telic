import { openGrant } from '../apple';
import { refuse } from '../http';
import type { Routes } from '../router';
import { deleteLogs, deletePerson, read } from '../services/deletion/person';
import { customersOf, deleteCustomer } from '../services/deletion/purchases';
import { isMadeUp } from '../walk';

const notTheCode = (why: string) => refuse('bad_request', why, { field: 'appleCode' });

/**
 * Deletes the account of the person who asks, or of a phone nobody signed in on. Of somebody signed in with Apple
 * nothing is deleted until Apple has taken their code, so a refusal, a missing key or no answer from Apple leaves all of it.
 * From then on the logs go first: when Apple or RevenueCat then does not answer, they are gone and the answer is
 * `upstream`. The phone can still call, and asking again with a new code finishes it. 204 means that all of it is done.
 */
export const deleteMe: NonNullable<Routes['DELETE /v1/me']> = async ({ env, who, body, now }) => {
  const me = await read(env.DB, who.person);
  if (!me) return refuse('unauthorized', 'This account was deleted');
  const madeUp = me.sub !== null && isMadeUp(env, me.sub);
  const customers = customersOf(env, me.customers, madeUp);

  let endSignIn = async () => {};
  if (me.sub !== null && !madeUp) {
    if (!body.appleCode) return notTheCode('Sign in with Apple can only be ended with a new code');
    const grant = await openGrant(env, body.appleCode, now);
    if (!grant) return notTheCode('Apple does not take this code');
    // The phone has another Apple ID now. Ending that one would be wrong, and this one cannot be ended with it.
    if (grant.sub !== me.sub) return notTheCode('The code is of another Apple ID');
    endSignIn = grant.end;
  }
  await deleteLogs(env.DB, me);
  const asked = await Promise.allSettled([endSignIn(), ...customers.map((id) => deleteCustomer(env, id))]);
  const failed = asked.find((a) => a.status === 'rejected');
  if (failed) throw failed.reason;
  await deletePerson(env.DB, me);
  return new Response(null, { status: 204 });
};
