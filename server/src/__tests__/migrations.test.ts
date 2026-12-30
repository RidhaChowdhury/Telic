import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Me } from '../../../src/contracts/api/payloads';
import { TestD1 } from '../../../tests/acceptance/data/d1';

import { appleKeys, phoneWith } from './phones';

const FILES = ['0001_baseline.sql', '0002_people.sql'] as const;
const ROOT = join(__dirname, '../../..');
const sql = (file: string) => readFileSync(join(ROOT, 'server/migrations', file), 'utf8');
const draft = (file: string) => join(ROOT, 'docs/contracts/db/server/migrations', file);

const tokenOf = (id: string) => id.padEnd(64, '0');
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const EARLY = '2026-12-20T10:00:00.000Z';
const LATE = '2026-12-21T10:00:00.000Z';

/** What the first server wrote, in its own words, so these tests hold after its code is gone. */
const register = (db: TestD1, id: string) =>
  db.rows('INSERT INTO devices (id, token_hash, created_at) VALUES (?, ?, ?)', id, hashOf(tokenOf(id)), EARLY);
const link = (db: TestD1, id: string, sub: string, name: string | null) => {
  db.rows(
    `INSERT INTO accounts (id, apple_sub, name, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (apple_sub) DO UPDATE SET name = COALESCE(excluded.name, accounts.name)`,
    `account-of-${id}`,
    sub,
    name,
    EARLY,
  );
  db.rows('UPDATE devices SET account_id = (SELECT id FROM accounts WHERE apple_sub = ?) WHERE id = ?', sub, id);
};
const store = (db: TestD1, device: string, id: string, body: unknown, at: string) =>
  db.rows(
    `INSERT INTO entries (device_id, id, kind, body, deleted, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (device_id, id) DO UPDATE SET body = excluded.body, deleted = excluded.deleted, updated_at = excluded.updated_at`,
    device,
    id,
    id.split(':')[0],
    body === null ? null : JSON.stringify(body),
    body === null ? 1 : 0,
    at,
  );

let db: TestD1;
const phone = (id: string) => phoneWith(db, tokenOf(id));
const entries = () => db.rows('SELECT * FROM entries ORDER BY device_id, id');
const realFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = appleKeys as unknown as typeof fetch;
  db = new TestD1();
  db.load(sql(FILES[0]));
  for (const id of ['alone', 'first', 'second', 'idle']) register(db, id);
  store(db, 'alone', 'profile', { goal: 'gain' }, EARLY);
  store(db, 'alone', 'food:1', { k: 1 }, EARLY);
  for (const id of ['food:1', 'food:gone', 'session:1']) store(db, 'first', id, { k: 1 }, EARLY);
  store(db, 'second', 'food:1', { k: 2 }, LATE);
  store(db, 'second', 'food:gone', null, LATE);
  link(db, 'first', 'sub-a', 'Sam');
  link(db, 'second', 'sub-a', null);
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

it.each(FILES)('%s is the reviewed draft, while the drafts are still there', (file) => {
  if (existsSync(draft(file))) expect(sql(file)).toBe(readFileSync(draft(file), 'utf8'));
  expect(sql(file)).not.toMatch(/\bDROP\b/);
});

it('the baseline changes nothing on a database that has the tables already', () => {
  const before = entries();
  db.load(sql(FILES[0]));
  expect(entries()).toEqual(before);
});

describe('0002 over old rows', () => {
  it('loses nothing and nobody, and gives nobody a yes', async () => {
    const before = entries();
    db.load(sql(FILES[1]));
    expect(entries()).toEqual(before);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
    expect(db.rows('SELECT id FROM devices WHERE person_id IS NULL')).toEqual([]);
    expect(db.rows('SELECT count(*) AS n FROM people')).toEqual([{ n: 3 }]);
    expect(db.rows('SELECT * FROM consents')).toEqual([]);
    expect(await phone('alone').held()).toEqual({ profile: { goal: 'gain' }, 'food:1': { k: 1 } });
  });

  it('two phones of one Apple ID share the newest copy of each thing', async () => {
    db.load(sql(FILES[1]));
    for (const id of ['first', 'second']) expect(await phone(id).held()).toEqual({ 'food:1': { k: 2 }, 'session:1': { k: 1 } });
    expect(db.rows("SELECT id, version, deleted, body FROM records WHERE person_id = 'account-of-first' ORDER BY id")).toEqual([
      { id: 'food:1', version: 1, deleted: 0, body: '{"k":2}' },
      { id: 'food:gone', version: 1, deleted: 1, body: null },
      { id: 'session:1', version: 1, deleted: 0, body: '{"k":1}' },
    ]);
    expect(Me.parse((await phone('second').send('GET', '/v1/me')).body).signedIn).toBe(true);
    expect(Me.parse((await phone('alone').send('GET', '/v1/me')).body).signedIn).toBe(false);
  });
});

describe('phones the first server wrote after 0002', () => {
  beforeEach(() => {
    db.load(sql(FILES[1]));
    register(db, 'late');
    store(db, 'late', 'food:late', { k: 9 }, LATE);
  });

  it('a new phone gets its person at its next call', async () => {
    expect(await phone('late').held()).toEqual({ 'food:late': { k: 9 } });
    expect(db.rows("SELECT person_id FROM devices WHERE id = 'late'")).toEqual([{ person_id: 'late' }]);
  });

  it('a phone that signed in there joins its person', async () => {
    link(db, 'late', 'sub-a', null);
    link(db, 'alone', 'sub-new', null);
    expect(await phone('late').held()).toMatchObject({ 'food:1': { k: 2 }, 'food:late': { k: 9 } });
    expect(await phone('alone').held()).toMatchObject({ profile: { goal: 'gain' } });
    expect(db.rows('SELECT id FROM devices WHERE person_id IS NULL OR person_id <> account_id')).toEqual([]);
    expect(db.rows('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('a no on another phone reaches its rows before it ever calls again', async () => {
    link(db, 'late', 'sub-a', null);
    await phone('first').answer('food', false, LATE);
    expect(db.rows("SELECT id FROM entries WHERE device_id = 'late'")).toEqual([]);
  });
});
