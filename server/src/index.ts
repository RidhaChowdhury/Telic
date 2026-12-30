import { verifyAppleToken } from './apple';

/**
 * Telic API on Cloudflare Workers + D1.
 *
 *   GET  /v1/health       -> { ok, version }      which code is running, so a walk knows whose server answers it
 *   POST /v1/devices      -> { token }            register a device (no account yet)
 *   POST /v1/auth/apple   { identityToken, name } -> { account }  verify Sign in with Apple, link this device
 *   POST /v1/entries      { changes } -> { accepted }  upsert or delete logged items
 *   GET  /v1/entries      -> { entries }          everything for this person, from every linked phone (restore)
 *   POST /v1/coach/chat   -> 501                  Pro coach, stubbed in v1
 *
 * Minimal local types instead of @cloudflare/workers-types, so the app's
 * package.json and lockfile stay untouched. Swap in the real types package
 * when this folder gets its own package.json.
 */

interface D1Result<T> {
  results: T[];
}
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}
interface Env {
  DB: D1Database;
  /** iOS bundle ID; Apple identity tokens must be issued for it. */
  APPLE_AUDIENCE?: string;
  /** Set by the deploy job (scripts/ci/same-server.sh). */
  VERSION?: string;
}

const MAX_CHANGES = 500;
const MAX_BODY_BYTES = 64 * 1024;
const KINDS = new Set(['profile', 'prefs', 'food', 'session', 'check', 'routine', 'program', 'exercise', 'lifting']);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function deviceFor(req: Request, env: Env): Promise<string | null> {
  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (token.length !== 64) return null;
  const row = await env.DB.prepare('SELECT id FROM devices WHERE token_hash = ?')
    .bind(await sha256(token))
    .first<{ id: string }>();
  return row?.id ?? null;
}

interface Change {
  id: string;
  deleted: boolean;
  body: unknown;
}

function validChange(c: unknown): c is Change {
  if (!c || typeof c !== 'object') return false;
  const x = c as Partial<Change>;
  if (typeof x.id !== 'string' || x.id.length > 128 || typeof x.deleted !== 'boolean') return false;
  return KINDS.has(x.id.split(':')[0] ?? '');
}

async function putEntries(req: Request, env: Env, device: string): Promise<Response> {
  const text = await req.text();
  if (text.length > MAX_CHANGES * MAX_BODY_BYTES) return json({ error: 'too large' }, 413);
  let parsed: { changes?: unknown };
  try {
    parsed = JSON.parse(text) as { changes?: unknown };
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const changes = Array.isArray(parsed.changes) ? parsed.changes.slice(0, MAX_CHANGES) : [];
  const now = new Date().toISOString();
  const accepted: string[] = [];
  const stmts: D1PreparedStatement[] = [];
  for (const c of changes) {
    if (!validChange(c)) continue;
    const body = c.deleted ? null : JSON.stringify(c.body);
    if (body && body.length > MAX_BODY_BYTES) continue;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO entries (device_id, id, kind, body, deleted, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (device_id, id) DO UPDATE SET body = excluded.body, deleted = excluded.deleted, updated_at = excluded.updated_at`,
      ).bind(device, c.id, c.id.split(':')[0], body, c.deleted ? 1 : 0, now),
    );
    accepted.push(c.id);
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ accepted });
}

async function getEntries(env: Env, device: string): Promise<Response> {
  // Every phone linked to the same person; the newest write of each id wins.
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.body, e.deleted, e.updated_at FROM entries e
     WHERE e.device_id IN (
       SELECT d2.id FROM devices d1 JOIN devices d2 ON d2.account_id = d1.account_id WHERE d1.id = ? AND d1.account_id IS NOT NULL
       UNION SELECT ?
     )
     ORDER BY e.updated_at ASC`,
  )
    .bind(device, device)
    .all<{ id: string; body: string | null; deleted: number; updated_at: string }>();
  const latest = new Map<string, { id: string; body: string | null; deleted: number; updated_at: string }>();
  for (const r of results) latest.set(r.id, r);
  const entries = [...latest.values()]
    .filter((r) => !r.deleted && r.body)
    .map((r) => ({ id: r.id, body: JSON.parse(r.body!), updatedAt: r.updated_at }));
  return json({ entries });
}

async function linkApple(req: Request, env: Env, device: string): Promise<Response> {
  let body: { identityToken?: unknown; name?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  if (typeof body.identityToken !== 'string' || body.identityToken.length > 8192) return json({ error: 'bad token' }, 400);
  const who = await verifyAppleToken(body.identityToken, { audience: env.APPLE_AUDIENCE ?? 'com.telic.ios' });
  if (!who) return json({ error: 'invalid apple token' }, 401);
  const name = typeof body.name === 'string' ? body.name.slice(0, 120) : null;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO accounts (id, apple_sub, name, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (apple_sub) DO UPDATE SET name = COALESCE(excluded.name, accounts.name)`,
  )
    .bind(crypto.randomUUID(), who.sub, name, now)
    .run();
  const account = await env.DB.prepare('SELECT id FROM accounts WHERE apple_sub = ?').bind(who.sub).first<{ id: string }>();
  if (!account) return json({ error: 'server error' }, 500);
  await env.DB.prepare('UPDATE devices SET account_id = ? WHERE id = ?').bind(account.id, device).run();
  return json({ account: account.id });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    try {
      if (req.method === 'GET' && pathname === '/v1/health') return json({ ok: true, version: env.VERSION ?? '' });

      if (req.method === 'POST' && pathname === '/v1/devices') {
        const token = randomToken();
        await env.DB.prepare('INSERT INTO devices (id, token_hash, created_at) VALUES (?, ?, ?)')
          .bind(crypto.randomUUID(), await sha256(token), new Date().toISOString())
          .run();
        return json({ token }, 201);
      }

      const device = await deviceFor(req, env);
      if (!device) return json({ error: 'unauthorized' }, 401);

      if (pathname === '/v1/entries' && req.method === 'POST') return putEntries(req, env, device);
      if (pathname === '/v1/entries' && req.method === 'GET') return getEntries(env, device);
      if (pathname === '/v1/auth/apple' && req.method === 'POST') return linkApple(req, env, device);
      if (pathname === '/v1/coach/chat' && req.method === 'POST') return json({ error: 'coach chat is not built yet' }, 501);
      return json({ error: 'not found' }, 404);
    } catch {
      return json({ error: 'server error' }, 500);
    }
  },
};
