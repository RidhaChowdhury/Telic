import { verifyAppleToken } from './apple';
import { getMe, putConsents } from './consents';
import { json, refuse } from './http';
import { endToken, register, signIn } from './people';
import { answer, endpointOf, type Env, type Routes } from './router';
import { getEntries, postEntries } from './routes/entries';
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
    const apple = await verifyAppleToken(body.identityToken, { audience: env.APPLE_AUDIENCE ?? 'com.telic.ios' });
    if (!apple) return refuse('bad_request', 'Not a valid Apple token', { field: 'identityToken' });
    const caller = await signIn(env.DB, await hashOf(tokenOf(request) ?? ''), { sub: apple.sub, name: body.name }, now);
    return caller ? json({ account: caller.person }) : refuse('unauthorized', 'This phone was signed out');
  },

  'GET /v1/me': ({ env, who }) => getMe(env.DB, who),
  'PUT /v1/consents': ({ env, who, body, now }) => putConsents(env.DB, body, who, now),
  'GET /v1/entries': getEntries,
  'POST /v1/entries': postEntries,

  // Only old builds call this. What they send is not read.
  'POST /v1/coach/chat': async () => refuse('not_built', 'Kept for old builds'),
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const now = new Date().toISOString();
      return (await walkPerson(request, env, now)) ?? (await answer(ROUTES, request, env, now));
    } catch (e) {
      const failed = refuse('server_error', 'Our fault');
      const { requestId } = (await failed.clone().json()) as { requestId: string };
      // The route as the contract writes it, never the address or the body: those can hold what a person sent.
      const route = endpointOf(request)?.key;
      console.error(JSON.stringify({ route, error: e instanceof Error ? e.name : 'unknown', requestId }));
      return failed;
    }
  },
};
