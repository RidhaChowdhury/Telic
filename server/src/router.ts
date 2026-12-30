import { z } from 'zod';

import { ENDPOINTS, type Endpoint, type EndpointKey } from '../../src/contracts/api/endpoints';
import { list } from '../../src/contracts/common';

import { hasYes } from './consents';
import type { Caller, D1Database } from './d1';
import { fieldOf, parseJson, readText, refuse } from './http';
import { callerOf } from './people';
import { hashOf, tokenOf } from './tokens';

/** What the deploy gives the server. */
export interface Env {
  DB: D1Database;
  /** iOS bundle ID; Apple identity tokens must be issued for it. */
  APPLE_AUDIENCE?: string;
  /** Set by the deploy job (scripts/ci/same-server.sh). */
  VERSION?: string;
  /** Only the test server has these two (walk.ts). */
  ENVIRONMENT?: string;
  WALK_SIGN_IN?: string;
}

type Contract = typeof ENDPOINTS;
type Part<K extends EndpointKey, P extends string> =
  Contract[K] extends Record<P, infer S extends z.ZodType> ? z.output<S> : undefined;

/** Looked at one by one where they are used, so one change that is wrong does not lose the others. */
const LOOSER = { 'POST /v1/entries': z.object({ changes: list(z.unknown(), 500) }) } satisfies Partial<
  Record<EndpointKey, z.ZodType>
>;
type BodyOf<K extends EndpointKey> = K extends keyof typeof LOOSER ? z.output<(typeof LOOSER)[K]> : Part<K, 'body'>;

/** A request that has passed everything its contract asks. */
export interface Call<K extends EndpointKey> {
  readonly env: Env;
  readonly request: Request;
  readonly now: string;
  /** Null where anyone may call. A hook has no caller either: it checks its own secret. */
  readonly who: Contract[K]['auth'] extends 'none' | 'hook' ? null : Caller;
  readonly params: Part<K, 'params'>;
  readonly query: Part<K, 'query'>;
  readonly body: BodyOf<K>;
}
export type Routes = { readonly [K in EndpointKey]?: (call: Call<K>) => Promise<Response> };

const PATHS = (Object.keys(ENDPOINTS) as EndpointKey[]).map((key) => {
  const [method = '', path = ''] = key.split(' ');
  return { key, method, path, pattern: new RegExp(`^${path.replace(/\{(\w+)\}/g, '(?<$1>[^/]+)')}$`) };
});

/** The endpoint a request is for, as the contract writes it, and what is in its path. */
export function endpointOf(request: Request): { key: EndpointKey; params: Record<string, string> } | null {
  const { pathname } = new URL(request.url);
  const mine = PATHS.filter((p) => p.method === request.method);
  const found = mine.find((p) => p.path === pathname) ?? mine.find((p) => p.pattern.test(pathname));
  if (!found) return null;
  try {
    const parts = Object.entries(found.pattern.exec(pathname)?.groups ?? {});
    return { key: found.key, params: Object.fromEntries(parts.map(([k, v]) => [k, decodeURIComponent(v)])) };
  } catch {
    // Not text at all, such as "%E0%A4%A".
    return null;
  }
}

const notInShape = (error: z.ZodError) => refuse('bad_request', 'Not what the contract asks', { field: fieldOf(error) });

/** The body in the shape of the contract, or the refusal. */
async function bodyOf(request: Request, key: EndpointKey, endpoint: Endpoint): Promise<{ body: unknown } | Response> {
  const shape = (LOOSER as Partial<Record<EndpointKey, z.ZodType>>)[key] ?? endpoint.body;
  if (!shape) return { body: undefined };
  const text = await readText(request, endpoint.maxKb ?? 0);
  if (text === null) return refuse('too_large', 'Body over the limit');
  const parsed = text ? parseJson(text) : { ok: true as const, value: undefined };
  if (!parsed.ok) return refuse('bad_request', 'Not JSON');
  const body = shape.safeParse(parsed.value);
  return body.success ? { body: body.data } : notInShape(body.error);
}

/**
 * Checks a request in the order of docs/API_SPEC.md, and the first thing that fails answers: the route, the token, the
 * shape, the yes. An endpoint of the contract that nobody has built yet still asks for its yes first.
 */
export async function answer(routes: Routes, request: Request, env: Env, now: string): Promise<Response> {
  const found = endpointOf(request);
  if (!found) return refuse('not_found', 'No such route');
  const { key } = found;
  const endpoint: Endpoint = ENDPOINTS[key];
  const run = routes[key] as ((call: unknown) => Promise<Response>) | undefined;

  let who: Caller | null = null;
  if (endpoint.auth === 'device' || endpoint.auth === 'person') {
    const token = tokenOf(request);
    who = token ? await callerOf(env.DB, await hashOf(token), now) : null;
    if (!who) return refuse('unauthorized', 'No token, or one that has ended');
    if (endpoint.auth === 'person' && !who.signedIn) return refuse('unauthorized', 'Nobody has signed in on this phone');
  }

  const consented = async () => !endpoint.consent || !who || (await hasYes(env.DB, who.person, endpoint.consent));
  const noYes = () => refuse('consent_required', `No stored yes for ${endpoint.consent}`, { consent: endpoint.consent });
  if (!run) {
    if (endpoint.release !== 'R1' || !endpoint.consent) return refuse('not_found', 'No answer is made for this');
    return (await consented()) ? refuse('not_built', 'The yes is there, the answer is not made here') : noYes();
  }

  const params = endpoint.params?.safeParse(found.params);
  if (params && !params.success) return notInShape(params.error);
  const query = endpoint.query?.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (query && !query.success) return notInShape(query.error);
  const read = await bodyOf(request, key, endpoint);
  if (read instanceof Response) return read;
  if (!(await consented())) return noYes();
  return run({ env, request, now, who, params: params?.data, query: query?.data, body: read.body });
}
