import { json, refuse } from './http';
import { callerOf, signIn } from './people';
import type { Env } from './router';
import { hashOf, tokenOf } from './tokens';

/**
 * Signs a phone in as somebody who does not exist, so a walk can prove the backup: Apple's own sign-in cannot be
 * finished on a simulator. It is on the test server only, which has no real person's data. It is in no contract, and
 * the app does not know it. docs/ENV_SETUP.md, section 5.
 */
export const WALK_PATH = '/walk/person';
/** Never what Apple calls anybody: those are digits and dots. */
const MADE_UP = 'walk:';

/** Both are set in [env.staging.vars] of wrangler.toml and nowhere else, so one of them in a wrong place opens nothing. */
const here = (env: Env) => env.ENVIRONMENT === 'staging' && env.WALK_SIGN_IN === '1';

/**
 * Null when this is not the call, or not the test server: then the router answers as it does for any path it does not
 * know. Nothing that was sent is read, except the phone's own token. So nobody can ask to be somebody.
 */
export async function walkPerson(request: Request, env: Env, now: string): Promise<Response | null> {
  if (!here(env) || request.method !== 'POST' || new URL(request.url).pathname !== WALK_PATH) return null;
  const token = tokenOf(request);
  const who = token ? await callerOf(env.DB, await hashOf(token), now) : null;
  if (!who) return refuse('unauthorized', 'No token, or one that has ended');
  if (who.signedIn) {
    // A walk that is tried again finds its phone signed in already.
    const mine = await env.DB.prepare('SELECT apple_sub FROM people WHERE id = ?')
      .bind(who.person)
      .first<{ apple_sub: string }>();
    if (!mine?.apple_sub.startsWith(MADE_UP)) return refuse('bad_request', 'Somebody has signed in on this phone');
    return json({ account: who.person });
  }
  const caller = await signIn(env.DB, who, { sub: MADE_UP + crypto.randomUUID(), name: null }, now);
  return caller ? json({ account: caller.person }) : refuse('unauthorized', 'This phone was signed out');
}
