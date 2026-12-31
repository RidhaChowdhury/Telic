import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { PhoneDatabase } from '../../../tests/acceptance/data/expo-sqlite';
import { EMPTY_LOG } from '@/state/logStore';

import type { SyncDb } from '../db/migrations';
import { LogProblem } from '../db/problem';

/** A log that is there and cannot be used is not an empty one: the app is told why, and writes nothing over it. */
const files = new Map<string, string>();
let phone: PhoneDatabase | null = null;
let client: { getDb: () => SyncDb | null };
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => files.get(k) ?? null,
    setItem: async (k: string, v: string) => void files.set(k, v),
  },
}));
// The web has no database. A phone takes client.native.ts, which Jest would not.
jest.mock('../db/client', () => ({ getDb: () => (phone ? client.getDb() : null) }));
jest.mock('expo-sqlite', () => ({ openDatabaseSync: (name: string) => phoneModule().openDatabaseSync(name) }));
const phoneModule = () => phone!.module as unknown as { openDatabaseSync: (name: string) => unknown };

const open = () => {
  let store!: ReturnType<(typeof import('../logPersistence'))['createLogPersistence']>;
  jest.isolateModules(() => {
    client = jest.requireActual('../db/client.native');
    store = (jest.requireActual('../logPersistence') as typeof import('../logPersistence')).createLogPersistence();
  });
  return store;
};
const KEY = 'telic.log.v1';

beforeEach(() => {
  files.clear();
  phone = null;
});

it('a saved log that cannot be read stays as it is, and nothing is saved over it', async () => {
  files.set(KEY, '{"food": [');
  const store = open();
  await expect(store.load()).rejects.toMatchObject({ name: 'LogProblem', what: 'open' });
  await expect(store.save(EMPTY_LOG)).rejects.toThrow('not read yet');
  expect(files.get(KEY)).toBe('{"food": [');
});

it('the same, when the old log cannot be read on its way into the database', async () => {
  phone = new PhoneDatabase();
  files.set(KEY, '{"food": [');
  await expect(open().load()).rejects.toMatchObject({ what: 'open' });
  files.set(KEY, JSON.stringify({ profile: { heightCm: 180 } }));
  expect((await open().load()).profile.heightCm).toBe(180);
});

it('an update without space says so, and works when it is asked again after some was made', async () => {
  phone = new PhoneDatabase();
  phone.file.exec(readFileSync('tests/acceptance/data/phone-v1.sql', 'utf8'));
  phone.full(true);
  const store = open();
  await expect(store.load()).rejects.toMatchObject({ name: 'LogProblem', what: 'update' });
  await expect(store.save(EMPTY_LOG)).rejects.toThrow('not read yet');
  phone.full(false);
  expect((await store.load()).food.length).toBeGreaterThan(0);
});

it('says the phone is full also when the database does not close after it', async () => {
  phone = new PhoneDatabase();
  phone.file.exec(readFileSync('tests/acceptance/data/phone-v1.sql', 'utf8'));
  phone.full(true);
  // What SQLite says while a statement is still open.
  phone.client.closeSync = () => {
    throw new Error('unable to close due to unfinalized statements');
  };
  const store = open();
  await expect(store.load()).rejects.toMatchObject({ name: 'LogProblem', what: 'update', full: true });
  // No empty log in another place either.
  await expect(store.save(EMPTY_LOG)).rejects.toThrow('not read yet');
  expect(files.size).toBe(0);
});

it('says so too when the update stops for another reason', async () => {
  phone = new PhoneDatabase();
  phone.file.exec('CREATE TABLE records (x); PRAGMA user_version = 1;');
  await expect(open().load()).rejects.toMatchObject({ name: 'LogProblem', what: 'update', full: false });
});

it('opens a log with a damaged row in it', async () => {
  phone = new PhoneDatabase();
  phone.file.exec(readFileSync('tests/acceptance/data/phone-v1.sql', 'utf8'));
  phone.file.exec(
    `UPDATE workout_sessions SET body = '{"id":' WHERE id = 's-run'; UPDATE food_entries SET body = '{"id":' WHERE id = 'f-oats'`,
  );
  const log = await open().load();
  expect(log.food.length).toBeGreaterThan(0);
  expect(log.food.map((f) => f.id)).not.toContain('f-oats');
  expect(log.sessions.map((s) => s.id)).not.toContain('s-run');
});

it('says the phone is full also when it was full before Telic was ever opened', async () => {
  phone = new PhoneDatabase();
  // Room for a few tables only. SQLite takes no limit of 0, which is what an empty file has.
  phone.file.pragma('max_page_count = 4');
  await expect(open().load()).rejects.toMatchObject({ name: 'LogProblem', what: 'update', full: true });
});

/** The SQLite module's errors can be of another realm's Error, as under Jest once a second file loads it. */
it('reads that the phone is full from an error that is not this Error', () => {
  const cause: unknown = runInNewContext("new Error('database or disk is full')");
  expect(cause instanceof Error).toBe(false);
  expect(new LogProblem('update', new Error('Failed to run the query', { cause })).full).toBe(true);
});
