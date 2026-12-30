import type { ConsentKind } from '@/contracts/consent';

import worker from '../../../server/src/index';

import type { TestD1 } from './d1';

/** The server, called the way a phone calls it. */
const server = worker as unknown as { fetch(request: Request, env: unknown): Promise<Response> };

export const NOW = '2026-12-30T18:00:00.000Z';

/** The date stands still. Timers stay real, so nothing that waits is stuck. */
export const stopTheClock = () =>
  jest.useFakeTimers({
    now: new Date(NOW),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });

export interface Answer {
  readonly status: number;
  readonly body: unknown;
}

export interface Phone {
  send(method: string, path: string, body?: unknown): Promise<Answer>;
  answer(kind: ConsentKind, granted: boolean, at: string, wording?: string): Promise<Answer>;
}

export async function ask(db: TestD1, method: string, path: string, body?: unknown, token?: string): Promise<Answer> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Telic-App': '1.0.0 (1)' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const init = body === undefined ? { method, headers } : { method, headers, body: JSON.stringify(body) };
  const res = await server.fetch(new Request(`https://telic.test${path}`, init), { DB: db.forOneCall() });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

export async function newPhone(db: TestD1): Promise<Phone> {
  const made = await ask(db, 'POST', '/v1/devices', { adult: true });
  if (made.status !== 201) throw new Error(`POST /v1/devices answered ${made.status}, not 201`);
  return phoneWith(db, (made.body as { token: string }).token);
}

/** A phone that got this token from the server before. */
export function phoneWith(db: TestD1, token: string): Phone {
  return {
    send: (method, path, body) => ask(db, method, path, body, token),
    answer: (kind, granted, at, wording = '2026-12-30') =>
      ask(db, 'PUT', '/v1/consents', { consents: [{ kind, granted, at, wording }] }, token),
  };
}

/**
 * A phone whose person has signed in with Apple, which POST /v1/entries needs. Apple is not asked here: the only
 * person in the database is given a made-up Apple id, in the tables of migrations 0001 and 0002.
 */
export async function newSignedInPhone(db: TestD1): Promise<Phone> {
  const phone = await newPhone(db);
  const person = db.rows('SELECT person_id AS id FROM devices')[0]?.id;
  if (typeof person !== 'string') throw new Error('POST /v1/devices left devices.person_id empty');
  db.rows("UPDATE people SET apple_sub = '000000.test' WHERE id = ?", person);
  db.rows("INSERT INTO accounts (id, apple_sub, created_at) VALUES (?, '000000.test', ?)", person, NOW);
  db.rows('UPDATE devices SET account_id = ?', person);
  return phone;
}
