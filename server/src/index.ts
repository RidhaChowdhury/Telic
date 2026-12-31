import { ENDPOINTS } from '../../src/contracts/api/endpoints';
import { ERRORS } from '../../src/contracts/api/errors';

import { appOf, verifyAppleToken } from './apple';
import { getMe, putConsents } from './consents';
import { json, refuse } from './http';
import { endToken, phoneWith, register, signIn } from './people';
import { answer, endpointOf, type Env, type Routes } from './router';
import { deleteMe } from './routes/account';
import { deleteEntries, getEntries, postEntries } from './routes/entries';
import { getPlan, refreshPlan, revenueCatHook } from './routes/entitlement';
import { lookUpBarcode, searchFoods } from './routes/food';
import { NotSetUp, Unanswered } from './services/deletion/outside';
import { hashOf, newToken, tokenOf } from './tokens';
import { walkPerson } from './walk';

/** What each endpoint of the contract does. The router has checked the request before it gets here. */
const ROUTES: Routes = {
  // Which code is running, so a walk knows whose server answers it.
  'GET /v1/health': async ({ env }) => json({ ok: true, version: env.VERSION ?? '' }),

  'POST /v1/devices': async ({ env, body, now }) => {
    const token = newToken();
    await register(env.DB, await hashOf(token), body?.adult === true, now);
    return json({ token }, 201);
  },

  'DELETE /v1/devices/current': async ({ env, request }) => {
    await endToken(env.DB, await hashOf(tokenOf(request) ?? ''));
    return new Response(null, { status: 204 });
  },

  'POST /v1/auth/apple': async ({ env, request, body, now }) => {
    const apple = await verifyAppleToken(body.identityToken, { audience: appOf(env) });
    if (!apple) return refuse('bad_request', 'Not a valid Apple token', { field: 'identityToken' });
    const caller = await signIn(env.DB, await hashOf(tokenOf(request) ?? ''), { sub: apple.sub, name: body.name }, now);
    return caller ? json({ account: caller.person }) : refuse('unauthorized', 'This phone was signed out');
  },

  'GET /v1/me': ({ env, who, now }) => getMe(env, who, now),
  'DELETE /v1/me': deleteMe,
  'PUT /v1/consents': ({ env, who, body, now }) => putConsents(env, body, who, now),
  'GET /v1/entries': getEntries,
  'POST /v1/entries': postEntries,
  'DELETE /v1/entries': deleteEntries,
  'GET /v1/foods/search': searchFoods,
  'GET /v1/foods/barcode/{code}': lookUpBarcode,
  'GET /v1/plan': getPlan,
  'POST /v1/plan/refresh': refreshPlan,
  'POST /v1/webhooks/revenuecat': revenueCatHook,

  // Only old builds call this. What they send is not read.
  'POST /v1/coach/chat': async () => refuse('not_built', 'Kept for old builds'),
};

/** Cloudflare's rate limit binding. A binding has one number, so there is one for each number in the contract. */
interface Limiter {
  limit(count: { key: string }): Promise<{ success: boolean }>;
}
type Limits = { readonly [binding: `PER_MINUTE_${number}`]: Limiter | undefined };

/** Every request counts by its address, up to the highest number of the contract, before anything reads the database. */
const FLOOD = 600;

/**
 * True while `key` is within `limit` a minute. A server without the binding, or whose binding fails, lets the request
 * through: better that than a server that answers nobody. It says which binding in the log, except on the test server,
 * which has none.
 */
async function within(env: Env & Limits, limit: number, key: string): Promise<boolean> {
  const binding = `PER_MINUTE_${limit}` as const;
  const limiter = env[binding];
  try {
    if (limiter) return (await limiter.limit({ key })).success;
  } catch {
    // The same as having none. What it threw is not logged: it can hold the key.
  }
  if (env.ENVIRONMENT !== 'staging') console.error(binding);
  return true;
}

function tooMany(limit: number): Response {
  const said = { error: 'rate_limited', message: `Over ${limit} a minute`, requestId: crypto.randomUUID(), retryAfterSec: 60 };
  return json(said, ERRORS.rate_limited.status);
}

/**
 * The address as a limit counts it. One IPv6 customer holds a whole /64, so those first 64 bits are the address, however
 * it was written. An IPv4 address inside IPv6 is that IPv4. Anything else stays as it came.
 */
function addressKey(address: string): string {
  const url = `http://[${address}]`;
  if (!URL.canParse(url)) return address;
  // The URL writes IPv6 one way: small letters, no leading zeros, no dots, and "::" for one run of zero groups.
  const [head = [], tail = []] = new URL(url).hostname
    .slice(1, -1)
    .split('::')
    .map((part) => (part ? part.split(':') : []));
  const groups = [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail];
  if (groups.slice(0, 6).join(':') !== '0:0:0:0:0:ffff') return groups.slice(0, 4).join(':');
  return groups
    .slice(6)
    .flatMap((group) => [parseInt(group, 16) >> 8, parseInt(group, 16) & 255])
    .join('.');
}

/**
 * Null while the request is within the limit of its address and of its endpoint. A phone counts by its token, which stays
 * the same when somebody signs in, or by its person. Only a token that is in the database counts so: anybody can invent a
 * new one for each request, so any other counts by the address. To know which it is, the database is read, which is why
 * the address is counted first.
 */
async function overLimit(request: Request, env: Env & Limits): Promise<Response | null> {
  const address = addressKey(request.headers.get('CF-Connecting-IP') ?? '');
  if (!(await within(env, FLOOD, `any ${address}`))) return tooMany(FLOOD);
  const key = endpointOf(request)?.key;
  if (!key) return null;
  const { limit, by } = ENDPOINTS[key].perMinute;
  const token = tokenOf(request);
  const hash = by !== 'address' && token ? await hashOf(token) : null;
  const phone = hash && (await phoneWith(env.DB, hash));
  const who = phone ? (by === 'person' && phone.person) || hash : address;
  return (await within(env, limit, `${key} ${who}`)) ? null : tooMany(limit);
}

export default {
  async fetch(request: Request, env: Env & Limits): Promise<Response> {
    try {
      const now = new Date().toISOString();
      return (
        (await overLimit(request, env)) ?? (await walkPerson(request, env, now)) ?? (await answer(ROUTES, request, env, now))
      );
    } catch (e) {
      const failed =
        e instanceof Unanswered
          ? refuse('upstream', e.message)
          : refuse('server_error', e instanceof NotSetUp ? e.message : 'Our fault');
      const { requestId } = (await failed.clone().json()) as { requestId: string };
      // The route as the contract writes it, never the address or the body: those can hold what a person sent.
      const route = endpointOf(request)?.key;
      console.error(JSON.stringify({ route, error: e instanceof Error ? e.name : 'unknown', requestId }));
      return failed;
    }
  },
};
