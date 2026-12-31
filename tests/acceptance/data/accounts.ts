import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import worker from '../../../server/src/index';

import { emptyD1, type TestD1 } from './d1';
import type { Outside } from './outside';
import { NOW, type Answer } from './server';

/**
 * People with something to delete. They register and sign in through the server's own routes. What no route makes yet
 * (coach turns, plan, counts) is put straight into the tables of docs/SCHEMA.md, section 6.
 */
const server = worker as unknown as { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };

const drafts = join(__dirname, '../../../docs/contracts/db/server/migrations');

/**
 * An empty database with every Release 1 table. A table the server has not shipped yet comes from the draft in
 * docs/contracts, one by one, so these tests do not wait for the tasks that ship them, in whatever order or part.
 */
export function wholeD1(): TestD1 {
  const db = emptyD1();
  if (!existsSync(drafts)) return db;
  const added = new Set<unknown>();
  const planned = emptyD1(drafts).rows(
    "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
  );
  for (const { type, name, tbl_name, sql } of planned) {
    const missing = type === 'table' ? !tables(db).includes(String(name)) : added.has(tbl_name);
    if (!missing) continue;
    db.load(String(sql));
    added.add(name);
  }
  return db;
}

const tables = (db: TestD1) =>
  db.rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => String(t.name));

/** Every row, in any table, that holds one of these texts. */
export const rowsHolding = (db: TestD1, texts: readonly string[]) =>
  tables(db).flatMap((table) =>
    db
      .rows(`SELECT * FROM "${table}"`)
      .filter((row) => texts.some((t) => JSON.stringify(row).includes(t)))
      .map((row) => ({ table, row })),
  );

/** Calls the server, and waits also for work it does after its answer. */
export async function call(
  db: TestD1,
  settings: Record<string, string>,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<Answer> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Telic-App': '1.0.0 (1)' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const sent = body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) };
  const after: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void after.push(p), passThroughOnException: () => undefined };
  const res = await server.fetch(
    new Request(`https://telic.test${path}`, { method, headers, ...sent }),
    { ...settings, DB: db },
    ctx,
  );
  const text = await res.text();
  await Promise.allSettled(after);
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

export interface Phone {
  readonly token: string;
  /** The person's id, which is also their customer id at RevenueCat (docs/API_SPEC.md, section 6). */
  readonly person: string;
  send(method: string, path: string, body?: unknown): Promise<Answer>;
  /** Taps Delete everything. Null: never signed in with Apple. */
  deleteAccount(appleCode: string | null): Promise<Answer>;
}

const personOf = (db: TestD1, token: string) =>
  String(
    db.rows('SELECT person_id FROM devices WHERE token_hash = ?', createHash('sha256').update(token).digest('hex'))[0]?.person_id,
  );

function phoneWith(db: TestD1, outside: Outside, token: string): Phone {
  const send = (method: string, path: string, body?: unknown) => call(db, outside.settings, method, path, body, token);
  const person = personOf(db, token);
  outside.secrets.push(token, ...marksOf(db, person));
  return {
    token,
    person,
    send,
    deleteAccount: (appleCode) => send('DELETE', '/v1/me', { appleCode }),
  };
}

export async function namelessPhone(db: TestD1, outside: Outside): Promise<Phone> {
  const made = await call(db, outside.settings, 'POST', '/v1/devices', { adult: true });
  if (made.status !== 201) throw new Error(`POST /v1/devices answered ${made.status}, not 201`);
  return phoneWith(db, outside, (made.body as { token: string }).token);
}

/** A phone whose person signed in with Apple. A second one with the same `sub` joins the same person. */
export async function signedInPhone(db: TestD1, outside: Outside, sub: string, name: string): Promise<Phone> {
  const { token } = await namelessPhone(db, outside);
  outside.secrets.push(name);
  const body = { identityToken: outside.identityToken(sub), name };
  const answer = await call(db, outside.settings, 'POST', '/v1/auth/apple', body, token);
  if (answer.status !== 200) throw new Error(`POST /v1/auth/apple answered ${answer.status}: ${JSON.stringify(answer.body)}`);
  return phoneWith(db, outside, token);
}

export const DRINK = 'water:drink-1';
export const drink = (name: string) => ({
  id: 'drink-1',
  day: '2026-12-30',
  at: '2026-12-30T08:00:00.000Z',
  ml: 500,
  vessel: `${name}'s bottle`,
});

/** Says yes to food and water, and backs up one drink. */
export async function backUpADrink(phone: Phone, name: string) {
  await phone.send('PUT', '/v1/consents', {
    consents: [{ kind: 'food', granted: true, at: '2026-12-30T07:00:00.000Z', wording: '2026-12-30' }],
  });
  const change = { id: DRINK, deleted: false, editedAt: '2026-12-30T08:00:00.000Z', baseVersion: 0, body: drink(name) };
  const { status, body } = await phone.send('POST', '/v1/entries', { changes: [change] });
  if (status !== 200 || !JSON.stringify((body as { accepted?: unknown }).accepted).includes(DRINK))
    throw new Error(`The drink was not taken: ${status} ${JSON.stringify(body)}`);
}

const insert = (db: TestD1, table: string, row: Record<string, unknown>) =>
  db.rows(
    `INSERT INTO "${table}" (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row)
      .map(() => '?')
      .join(', ')})`,
    ...Object.values(row),
  );

/**
 * Coach history, plan, and what is counted for a person. Every text names them, and the ids are the same for everybody,
 * so a delete that looks only at an id would take the rows of somebody else.
 */
export function addCoachAndPlan(db: TestD1, person: string, name: string) {
  const message = JSON.stringify({ id: 'm1', text: `${name} asks about a sore knee` });
  insert(db, 'records', {
    person_id: person,
    id: 'coach_message:m1',
    kind: 'coach_message',
    version: 1,
    edited_at: NOW,
    seq: 1,
    body: message,
    received_at: NOW,
  });
  insert(db, 'coach_turns', {
    id: 'turn-1',
    person_id: person,
    status: 'done',
    state: message,
    result: message,
    route: 'full',
    model: 'a-model',
    started_at: NOW,
    touched_at: NOW,
  });
  insert(db, 'coach_refusals', { person_id: person, target: `${name}: less food`, reason: 'rule', last_at: NOW });
  insert(db, 'usage', { person_id: person, what: 'coach', period: '2026-12-30', used: 3 });
  // Photos are read and not kept. What is left of one is that it was counted.
  insert(db, 'usage', { person_id: person, what: 'photo', period: '2026-12-30', used: 1 });
  insert(db, 'counted', { person_id: person, id: 'photo-1', at: NOW });
  insert(db, 'entitlements', { person_id: person, plan: 'pro', state: 'active', checked_at: NOW });
}

/** A row from the first server, which kept them by phone in `entries`. Nothing to do once that table is gone. */
export function haveAnOldLog(db: TestD1, person: string, name: string) {
  if (!tables(db).includes('entries')) return;
  for (const { id } of db.rows('SELECT id FROM devices WHERE person_id = ?', person))
    insert(db, 'entries', { device_id: id, id: 'food:old', kind: 'food', body: JSON.stringify({ name }), updated_at: NOW });
}

/**
 * The first server signs a phone in. It writes only `account_id`, so `person_id` still says who had the phone before,
 * and from then on the phone is the new person's (server/src/d1.ts). Without that column: signed in like any other.
 */
export function signInAtTheFirstServer(db: TestD1, phone: Phone, person: string) {
  const kept = db.rows("SELECT name FROM pragma_table_info('devices')").some((c) => c.name === 'account_id');
  const tokenHash = createHash('sha256').update(phone.token).digest('hex');
  db.rows(`UPDATE devices SET ${kept ? 'account_id' : 'person_id'} = ? WHERE token_hash = ?`, person, tokenHash);
}

/** Totals that name nobody. */
export function countTheDay(db: TestD1) {
  insert(db, 'counts', { day: '2026-12-30', name: 'plan_opened', times: 4 });
  insert(db, 'spend_days', { day: '2026-12-30', micro_usd: 1234 });
}

/** All that points to a person in the database: their id, phones, token hashes, Apple ID and name. */
export function marksOf(db: TestD1, person: string, ...more: string[]) {
  const phones = db.rows('SELECT id, token_hash FROM devices WHERE person_id = ?', person);
  return [person, ...phones.flatMap((p) => [String(p.id), String(p.token_hash)]), ...more];
}
