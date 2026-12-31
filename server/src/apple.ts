import { z } from 'zod';

import type { Env } from './router';
import { ask, NotSetUp, Unanswered, type EnvWithKeys } from './services/deletion/outside';

/**
 * Sign in with Apple: `verifyAppleToken` says who somebody is, `openGrant` ends it when they delete their account.
 * https://developer.apple.com/documentation/signinwithapplerestapi
 */

export const APPLE_ISSUER = 'https://appleid.apple.com';
export const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';

export interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

export type KeyFetcher = () => Promise<Jwk[]>;

export const fetchAppleKeys: KeyFetcher = async () => {
  const res = await ask('Apple', APPLE_KEYS_URL);
  if (!res.ok) throw new Unanswered('Apple', res.status);
  return ((await res.json()) as { keys: Jwk[] }).keys;
};

function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 2 ? '==' : s.length % 4 === 3 ? '=' : '';
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson<T>(s: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as T;
}

export interface AppleIdentity {
  sub: string;
  email: string | null;
}

/** Our bundle ID: whom Apple's tokens must be for, and who we are when we ask Apple something. */
export const appOf = (env: Env) => env.APPLE_AUDIENCE ?? 'com.telic.ios';

/**
 * Checks an identity token (a JWT signed by Apple, RS256): the signature against Apple's published keys, the issuer, the
 * audience (our bundle ID) and expiry. Returns Apple's stable user id ("sub").
 */
export async function verifyAppleToken(
  token: string,
  opts: { audience: string; keys?: KeyFetcher; now?: number },
): Promise<AppleIdentity | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let payload: { iss?: string; aud?: string | string[]; exp?: number; sub?: string; email?: string };
  try {
    header = b64urlJson(h);
    payload = b64urlJson(p);
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;

  const jwk = (await (opts.keys ?? fetchAppleKeys)()).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;

  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== APPLE_ISSUER || !aud.includes(opts.audience)) return null;
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
  return { sub: payload.sub, email: payload.email ?? null };
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const text = (s: string) => new TextEncoder().encode(s);

/** The .p8 file as it is, or on one line with \n in it, as .env.example says. */
async function signingKey(p8: string): Promise<CryptoKey> {
  try {
    const der = b64urlBytes(p8.replace(/-----[^-]+-----|\\n|[\s=]/g, ''));
    return await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  } catch {
    throw new NotSetUp('APPLE_PRIVATE_KEY is not the text of a .p8 file');
  }
}

/** Proves to Apple that it is us who ask: a short-lived JWT, signed with our own key (ES256). */
async function ourSecret(env: EnvWithKeys, now: string): Promise<string> {
  const { APPLE_TEAM_ID: team, APPLE_KEY_ID: kid, APPLE_PRIVATE_KEY: p8 } = env;
  if (!team || !kid || !p8) throw new NotSetUp('the key of Sign in with Apple');
  const iat = Math.floor(Date.parse(now) / 1000);
  const part = (o: unknown) => b64url(text(JSON.stringify(o)));
  const said = `${part({ alg: 'ES256', kid })}.${part({ iss: team, iat, exp: iat + 300, aud: APPLE_ISSUER, sub: appOf(env) })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(p8), text(said));
  return `${said}.${b64url(new Uint8Array(signature))}`;
}

const Tokens = z.object({ id_token: z.string(), access_token: z.string(), refresh_token: z.string().optional() });

/** Somebody's Sign in with Apple for this app. Apple's tokens stay in here, and are never stored or handed on. */
export interface AppleGrant {
  readonly sub: string;
  end(): Promise<void>;
}

/** What Apple says when what is wrong is ours: the key, or the way we ask. */
const OUR_FAULT = ['invalid_client', 'unauthorized_client', 'unsupported_grant_type', 'invalid_scope'];

/** Null when Apple does not take the code: it was used, it is older than five minutes, or it was never a code. */
export async function openGrant(env: EnvWithKeys, code: string, now: string): Promise<AppleGrant | null> {
  const us = { client_id: appOf(env), client_secret: await ourSecret(env, now) };
  const post = (path: string, form: Record<string, string>) =>
    ask('Apple', `${APPLE_ISSUER}${path}`, { method: 'POST', body: new URLSearchParams({ ...us, ...form }) });

  const res = await post('/auth/token', { grant_type: 'authorization_code', code });
  const said: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    // Only a 4xx says what was wrong with what we sent. Anything else is Apple having trouble.
    const why = res.status < 500 ? (z.object({ error: z.string() }).safeParse(said).data?.error ?? '') : '';
    if (why === 'invalid_grant' || why === 'invalid_request') return null;
    if (why === 'invalid_client') throw new NotSetUp('Apple does not take our key');
    if (OUR_FAULT.includes(why)) throw new NotSetUp(`Apple answered ${why}`);
    throw new Unanswered('Apple', res.status);
  }
  const tokens = Tokens.safeParse(said).data;
  if (!tokens) throw new Unanswered('Apple', res.status);
  const who = await verifyAppleToken(tokens.id_token, { audience: appOf(env) });
  if (!who) return null;
  const { refresh_token, access_token } = tokens;
  return {
    sub: who.sub,
    async end() {
      const ended = await post(
        '/auth/revoke',
        refresh_token
          ? { token: refresh_token, token_type_hint: 'refresh_token' }
          : { token: access_token, token_type_hint: 'access_token' },
      );
      if (!ended.ok) throw new Unanswered('Apple', ended.status);
    },
  };
}
