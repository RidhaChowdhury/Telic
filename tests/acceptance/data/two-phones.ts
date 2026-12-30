import { PullResponse, PushResponse } from '@/contracts/api/payloads';
import type { Change } from '@/contracts/sync';

import type { TestD1 } from './d1';
import { newPhone, newSignedInPhone, NOW, type Phone } from './server';

/**
 * Two phones of one person, signed in with the same Apple ID. Apple is not asked here: the second phone is joined to
 * the first one's person in the tables of migrations 0001 and 0002, as signing in would do. Call it on an empty database.
 */
export async function twoPhones(db: TestD1): Promise<{ first: Phone; second: Phone }> {
  const first = await newSignedInPhone(db);
  const second = await newPhone(db);
  const person = db.rows('SELECT id FROM people WHERE apple_sub IS NOT NULL')[0]?.id;
  db.rows('UPDATE devices SET person_id = ?, account_id = ?', person, person);
  return { first, second };
}

/** The phone of another person, signed in with another Apple ID. Call it last. */
export async function somebodyElse(db: TestD1): Promise<Phone> {
  const phone = await newPhone(db);
  const person = db.rows('SELECT id FROM people WHERE apple_sub IS NULL AND id IN (SELECT person_id FROM devices)')[0]?.id;
  db.rows("UPDATE people SET apple_sub = '000001.test' WHERE id = ?", person);
  db.rows("INSERT INTO accounts (id, apple_sub, created_at) VALUES (?, '000001.test', ?)", person, NOW);
  db.rows('UPDATE devices SET account_id = ? WHERE person_id = ?', person, person);
  return phone;
}

/** A time on December 30, the day the clock of these tests stands on. It stands at 18:00. */
export const at = (clock: string) => `2026-12-30T${clock}:00.000Z`;

/** An edit made on a phone. `from` is the version that phone had when the person made it. 0: it made the record. */
export const edit = (id: string, body: unknown, editedAt: string, from: number): Change => ({
  id,
  deleted: false,
  editedAt,
  baseVersion: from,
  body,
});

export const removal = (id: string, editedAt: string, from: number): Change => ({
  id,
  deleted: true,
  editedAt,
  baseVersion: from,
  body: null,
});

/** Sends changes. Lists the contract lets the server leave out come back empty. */
export async function push(phone: Phone, ...changes: Change[]) {
  const answer = await phone.send('POST', '/v1/entries', { changes });
  if (answer.status !== 200) throw new Error(`POST /v1/entries answered ${answer.status}: ${JSON.stringify(answer.body)}`);
  const { accepted, versions = {}, stale = [], invalid = [] } = PushResponse.parse(answer.body);
  return { accepted, versions, stale, invalid };
}

/** Everything the server holds for this phone's person, read from the start, as a restore does. */
export const readAll = (phone: Phone) => readSince(phone, '0');

/** What changed since a cursor, and the cursor to ask with next time. */
export async function readSince(phone: Phone, since: string) {
  const answer = await phone.send('GET', `/v1/entries?since=${encodeURIComponent(since)}&limit=500`);
  if (answer.status !== 200) throw new Error(`GET /v1/entries answered ${answer.status}: ${JSON.stringify(answer.body)}`);
  const { entries, deleted = [], more = false, cursor } = PullResponse.parse(answer.body);
  if (more) throw new Error('These tests keep fewer records than fit in one page');
  if (cursor === undefined) throw new Error('GET /v1/entries with `since` does not say where to go on from');
  return {
    cursor,
    deleted,
    bodies: Object.fromEntries(entries.map((e) => [e.id, e.body])),
    versions: Object.fromEntries(entries.map((e) => [e.id, e.version])),
  };
}
