import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { EMPTY_LOG } from '@/data/logModel';

import { openLog, update } from '../damaged';
import { first, MIGRATIONS } from '../migrations';
import { schema } from '../schema';

// Only its hooks for live queries need it, and nothing here uses those.
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => {} }));

/**
 * The other tests use a driver that closes every query by itself. The phone's does not: it reads one row at a time, and
 * a query that was not read to its end stays open. This one does the same, under the phone's own Drizzle session.
 */
function phone() {
  const file = new DatabaseSync(':memory:');
  const prepareSync = (text: string) => {
    const statement = file.prepare(text);
    const run = (params: SQLInputValue[], raw: boolean) => {
      statement.setReturnArrays(raw);
      const rows = statement.iterate(...params);
      // Running it takes one step, as sqlite3_step does.
      const one = rows.next();
      return {
        changes: 0,
        lastInsertRowId: 0,
        getFirstSync: () => (one.done ? null : one.value),
        getAllSync: () => (one.done ? [] : [one.value, ...rows]),
      };
    };
    return {
      executeSync: (params: SQLInputValue[]) => run(params, false),
      executeForRawResultSync: (params: SQLInputValue[]) => run(params, true),
    };
  };
  return { file, db: drizzle({ prepareSync } as unknown as SQLiteDatabase, { schema }) };
}

test('a query with a row left open stops a table from being dropped, here as on the phone', () => {
  const { file, db } = phone();
  file.exec('CREATE TABLE a (x)');
  expect(db.get(sql`PRAGMA user_version`)).toEqual({ user_version: 0 });
  expect(() => db.run(sql`DROP TABLE a`)).toThrow();
  expect(first(phone().db, sql`PRAGMA user_version`)).toEqual({ user_version: 0 });
});

test('a new phone gets its log', () => {
  const { file, db } = phone();
  update(db);
  expect(file.prepare('PRAGMA user_version').get()).toEqual({ user_version: MIGRATIONS.length });
  expect(openLog(db)).toEqual(EMPTY_LOG);
});

test('the log of the last build is moved, also with a damaged row in it', () => {
  const { file, db } = phone();
  for (const step of MIGRATIONS[0]!) file.exec(step);
  file.exec('PRAGMA user_version = 1');
  file.exec(
    `INSERT INTO kv VALUES ('water', '{"v":[{"id":"w1","day":"2026-12-29","at":"2026-12-29T10:00:00.000Z","ml":500,"vessel":null}]}', 1)`,
  );
  file.exec(`INSERT INTO food_entries VALUES ('f1', '2026-12-29', '2026-12-29T10:00:00.000Z', 'not json')`);
  update(db);
  expect(openLog(db).water.map((w) => w.ml)).toEqual([500]);
  expect(file.prepare("SELECT count(*) AS n FROM kv WHERE key = 'damaged'").get()).toEqual({ n: 1 });
});
