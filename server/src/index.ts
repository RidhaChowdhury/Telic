import { ENDPOINTS, type Endpoint, type EndpointKey } from '../../src/contracts/api/endpoints';
import { AppleSignIn, DeviceNew } from '../../src/contracts/api/payloads';

import { verifyAppleToken } from './apple';
import { getMe, hasYes, putConsents } from './consents';
import type { D1Database } from './d1';
import { getEntries, putEntries } from './entries';
import { json, parseJson, readText, refuse } from './http';
import { callerOf, register, signIn } from './people';

interface Env {
  DB: D1Database;
  /** iOS bundle ID; Apple identity tokens must be issued for it. */
  APPLE_AUDIENCE?: string;
  /** Set by the deploy job (scripts/ci/same-server.sh). */
  VERSION?: string;
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

const pattern = (path: string) => new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}$`);

/** Every route of release 1 that sends something to an AI, or needs a yes of its own, from the contract. */
const NEEDS_YES = Object.entries<Endpoint>(ENDPOINTS)
  .filter(([, e]) => e.release === 'R1' && e.consent)
  .map(([key, e]) => {
    const [method = '', path = ''] = key.split(' ');
    return { method, path: pattern(path), consent: e.consent! };
  });

const contractRoute = (req: Request) => {
  const { pathname } = new URL(req.url);
  return Object.keys(ENDPOINTS).find((key) => {
    const [method, path = ''] = key.split(' ');
    return method === req.method && pattern(path).test(pathname);
  });
};

const maxKb = (key: EndpointKey) => (ENDPOINTS[key] as Endpoint).maxKb ?? 0;

async function linkApple(text: string, env: Env, who: { device: string; person: string }, now: string): Promise<Response> {
  const parsed = parseJson(text);
  const body = AppleSignIn.safeParse(parsed.ok ? parsed.value : null);
  if (!body.success) return refuse('bad_request', 'Not a sign-in', { field: body.error.issues[0]?.path.map(String).join('.') });
  const apple = await verifyAppleToken(body.data.identityToken, { audience: env.APPLE_AUDIENCE ?? 'com.telic.ios' });
  if (!apple) return refuse('bad_request', 'Not a valid Apple token', { field: 'identityToken' });
  const { person } = await signIn(env.DB, who, { sub: apple.sub, name: body.data.name }, now);
  return json({ account: person });
}

async function handle(req: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(req.url);
  const route = `${req.method} ${pathname}`;
  const now = new Date().toISOString();
  const db = env.DB;

  // Which code is running, so a walk knows whose server answers it.
  if (route === 'GET /v1/health') return json({ ok: true, version: env.VERSION ?? '' });

  if (route === 'POST /v1/devices') {
    const text = await readText(req, maxKb(route));
    if (text === null) return refuse('too_large', 'Body over the limit');
    const parsed = text ? parseJson(text) : null;
    const body = DeviceNew.optional().safeParse(parsed ? (parsed.ok ? parsed.value : null) : undefined);
    if (!body.success) return refuse('bad_request', 'Not a registration', { field: 'adult' });
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    await register(db, await sha256(token), body.data?.adult === true, now);
    return json({ token }, 201);
  }

  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const who = token.length === 64 ? await callerOf(db, await sha256(token), now) : null;
  if (!who) return refuse('unauthorized', 'No token, or one that has ended');

  const guarded = NEEDS_YES.find((r) => r.method === req.method && r.path.test(pathname));
  if (guarded) {
    if (!(await hasYes(db, who.person, guarded.consent)))
      return refuse('consent_required', `No stored yes for ${guarded.consent}`, { consent: guarded.consent });
    return refuse('not_built', 'The yes is there, the answer is not made here');
  }
  if (route === 'GET /v1/me') return getMe(db, who);
  if (route === 'GET /v1/entries') return getEntries(db, who);
  // Only old builds call this. What they send is not read.
  if (route === 'POST /v1/coach/chat') return refuse('not_built', 'Kept for old builds');
  if (route === 'PUT /v1/consents' || route === 'POST /v1/entries' || route === 'POST /v1/auth/apple') {
    const text = await readText(req, maxKb(route));
    if (text === null) return refuse('too_large', 'Body over the limit');
    if (route === 'PUT /v1/consents') return putConsents(db, text, who, now);
    if (route === 'POST /v1/entries') return putEntries(db, text, who, now, !req.headers.has('X-Telic-App'));
    return linkApple(text, env, who, now);
  }
  return refuse('not_found', 'No such route');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handle(req, env);
    } catch (e) {
      const answer = refuse('server_error', 'Our fault');
      const { requestId } = (await answer.clone().json()) as { requestId: string };
      // The route as the contract writes it, never the address or the body: those can hold what a person sent.
      console.error(JSON.stringify({ route: contractRoute(req), error: e instanceof Error ? e.name : 'unknown', requestId }));
      return answer;
    }
  },
};
