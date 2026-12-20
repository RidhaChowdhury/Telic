/**
 * Verifies a Sign in with Apple identity token (a JWT signed by Apple, RS256).
 * Checks the signature against Apple's published keys, the issuer, the
 * audience (our bundle ID) and expiry. Returns Apple's stable user id ("sub").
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
  const res = await fetch(APPLE_KEYS_URL);
  if (!res.ok) throw new Error(`apple keys ${res.status}`);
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
