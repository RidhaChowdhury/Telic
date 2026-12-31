import { generateKeyPairSync, sign, verify } from 'node:crypto';

/**
 * Apple and RevenueCat, only pretended: `fetch` is replaced, so no call leaves the machine. They answer in the shapes of
 * their own documents, and are as strict as the real ones where a mistake would only show with a real person:
 *
 * - Apple gives tokens for a code once, and only to somebody who signs with the app's own key.
 * - Apple answers 200 to a request to end a token it does not know. So `ended` says what really ended, not the status.
 * - RevenueCat is asked at version 1 of its API, https://www.revenuecat.com/docs/api-v1/customers. Version 2 needs a
 *   project id, and docs/ENV_SETUP.md has none. DELETE answers 404 for a customer it does not know. GET makes that
 *   customer, so looking whether somebody is gone brings them back.
 *
 * Any other address is written down in `strangers` and gets no answer.
 */
const APPLE = 'https://appleid.apple.com';
const APP = 'com.telic.ios';
const TEAM = 'TEAM000001';
const KEY_ID = 'KEY0000001';
const PURCHASES_KEY = 'pretended-purchases-key';
/** The longest Apple lets a client secret live: six months. */
const SIX_MONTHS = 15_777_000;

// Made for each run, so no key is in the repository.
const appleSigns = generateKeyPairSync('rsa', { modulusLength: 2048 });
const weSign = generateKeyPairSync('ec', { namedCurve: 'P-256' });

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const dec = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString()) as Record<string, unknown>;
const seconds = () => Math.floor(Date.now() / 1000);

/** Apple's word for who somebody is. */
function identityToken(sub: string) {
  const said = `${enc({ alg: 'RS256', kid: 'k' })}.${enc({ iss: APPLE, aud: APP, iat: seconds(), exp: seconds() + 600, sub })}`;
  return `${said}.${sign('RSA-SHA256', Buffer.from(said), appleSigns.privateKey).toString('base64url')}`;
}

/** Is this secret signed with our .p8 key, for our team and app, and not too old or too long? */
function isOurSecret(secret: string) {
  const [head = '', body = '', signature = ''] = secret.split('.');
  try {
    const { alg, kid } = dec(head);
    const { iss, sub, aud, iat, exp } = dec(body);
    return (
      alg === 'ES256' &&
      kid === KEY_ID &&
      iss === TEAM &&
      sub === APP &&
      aud === APPLE &&
      Number(iat) <= seconds() &&
      Number(exp) > seconds() &&
      Number(exp) <= seconds() + SIX_MONTHS &&
      verify(
        'sha256',
        Buffer.from(`${head}.${body}`),
        { key: weSign.publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      )
    );
  } catch {
    return false;
  }
}

/** `silent` never answers: the connection fails. The others answer with their status, `refused` as with a wrong key. */
export type Trouble = 'busy' | 'silent' | 'refused' | 'too often' | null;
const STATUS = { busy: 503, refused: 401, 'too often': 429 };

export function pretendOutside() {
  const trouble: { appleTokens: Trouble; appleEnds: Trouble; purchases: Trouble } = {
    appleTokens: null,
    appleEnds: null,
    purchases: null,
  };
  /** Codes and tokens Apple has given out, and whose they are. */
  const codes = new Map<string, string>();
  const tokens = new Map<string, string>();
  /** The Apple IDs whose Sign in with Apple was ended for this app. */
  const ended: string[] = [];
  /** Every request to Apple other than for its public keys. */
  const askedApple: string[] = [];
  const customers = new Set<string>();
  const strangers: string[] = [];
  /** What may never be in a log: every person, phone, name, Apple ID, code and token of this test. */
  const secrets: string[] = ['apple-code-', 'apple-access-', 'apple-refresh-'];
  /** What Apple's sheet hands to the app. */
  const signedByApple = (sub: string) => {
    const token = identityToken(sub);
    secrets.push(sub, token);
    return token;
  };
  let made = 0;

  const orTrouble = (kind: Trouble, answer: () => Response) => {
    if (kind === 'silent') throw new TypeError('fetch failed');
    return kind ? Response.json({ message: `Pretended: ${kind}` }, { status: STATUS[kind] }) : answer();
  };

  async function apple(req: Request, path: string): Promise<Response> {
    askedApple.push(`${req.method} ${path}`);
    const isForm = (req.headers.get('Content-Type') ?? '').startsWith('application/x-www-form-urlencoded');
    const form = new URLSearchParams(isForm ? await req.text() : '');
    const refuse = (error: string) => Response.json({ error }, { status: 400 });
    const ours = form.get('client_id') === APP && isOurSecret(form.get('client_secret') ?? '');
    if (path === '/auth/token')
      return orTrouble(trouble.appleTokens, () => {
        if (!ours) return refuse('invalid_client');
        if (form.get('grant_type') !== 'authorization_code') return refuse('unsupported_grant_type');
        const code = form.get('code') ?? '';
        const sub = codes.get(code);
        if (sub === undefined) return refuse('invalid_grant');
        codes.delete(code);
        made += 1;
        const [access, refresh] = [`apple-access-${made}`, `apple-refresh-${made}`];
        tokens.set(access, sub).set(refresh, sub);
        return Response.json({
          access_token: access,
          token_type: 'Bearer',
          expires_in: 3600,
          refresh_token: refresh,
          id_token: signedByApple(sub),
        });
      });
    return orTrouble(trouble.appleEnds, () => {
      if (!ours) return refuse('invalid_client');
      const sub = tokens.get(form.get('token') ?? '');
      if (sub !== undefined) ended.push(sub);
      return new Response(null, { status: 200 });
    });
  }

  function purchases(req: Request, id: string): Response {
    return orTrouble(trouble.purchases, () => {
      if (req.headers.get('Authorization') !== `Bearer ${PURCHASES_KEY}`) return Response.json({}, { status: 401 });
      const known = customers.has(id);
      if (req.method === 'GET') {
        customers.add(id);
        return Response.json({ subscriber: { original_app_user_id: id } }, { status: known ? 200 : 201 });
      }
      if (!known) return Response.json({}, { status: 404 });
      customers.delete(id);
      return Response.json({ app_user_id: id, deleted: true });
    });
  }

  async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const req = new Request(input, init);
    const { origin, pathname } = new URL(req.url);
    if (origin === APPLE && pathname === '/auth/keys')
      return Response.json({ keys: [{ ...appleSigns.publicKey.export({ format: 'jwk' }), kid: 'k', alg: 'RS256' }] });
    if (origin === APPLE && req.method === 'POST' && ['/auth/token', '/auth/revoke'].includes(pathname))
      return apple(req, pathname);
    const customer = /^\/v1\/subscribers\/([^/]+)$/.exec(pathname)?.[1];
    if (origin === 'https://api.revenuecat.com' && customer !== undefined && ['GET', 'DELETE'].includes(req.method))
      return purchases(req, decodeURIComponent(customer));
    strangers.push(`${req.method} ${origin}${pathname}`);
    throw new TypeError('fetch failed');
  }

  const realFetch = globalThis.fetch;
  globalThis.fetch = answer as typeof fetch;

  return {
    /** The server's settings, by the names in docs/ENV_SETUP.md. */
    settings: {
      APPLE_AUDIENCE: APP,
      APPLE_TEAM_ID: TEAM,
      APPLE_KEY_ID: KEY_ID,
      APPLE_PRIVATE_KEY: weSign.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      REVENUECAT_SECRET_KEY: PURCHASES_KEY,
    } as Record<string, string>,
    trouble,
    ended,
    askedApple,
    customers,
    strangers,
    secrets,
    identityToken: signedByApple,
    /** The one-time code of a person who has just signed in with Apple once more. */
    freshCode(sub: string) {
      made += 1;
      const code = `apple-code-${made}`;
      codes.set(code, sub);
      secrets.push(sub);
      return code;
    },
    close() {
      globalThis.fetch = realFetch;
    },
  };
}
export type Outside = ReturnType<typeof pretendOutside>;
