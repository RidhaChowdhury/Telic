import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { changed, drop, files, record } from '../checks/test-database.mjs';

test('a migration that was edited after it ran is named, a new one is not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ran-'));
  writeFileSync(join(dir, '0001_a.sql'), 'CREATE TABLE a (id TEXT);');
  const ran = files(dir);
  assert.deepEqual(changed(files(dir), ran), []);
  writeFileSync(join(dir, '0002_b.sql'), 'CREATE TABLE b (id TEXT);');
  assert.deepEqual(changed(files(dir), ran), []);
  writeFileSync(join(dir, '0001_a.sql'), 'CREATE TABLE a (id TEXT, more TEXT);');
  assert.deepEqual(changed(files(dir), ran), ['0001_a.sql']);
  assert.deepEqual(files(join(dir, 'none')), []);
});

test('what ran is written down once, and a reset leaves nothing, search tables included', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(record([{ name: "it's.sql", hash: '1' }]));
  db.exec(record([{ name: "it's.sql", hash: '2' }]));
  assert.deepEqual(db.prepare('SELECT name, hash FROM test_files').all().map((r) => ({ ...r })), [{ name: "it's.sql", hash: '2' }]);
  db.exec('CREATE TABLE people (id TEXT PRIMARY KEY); CREATE TABLE records (person TEXT REFERENCES people (id)); INSERT INTO people VALUES (1); INSERT INTO records VALUES (1)');
  db.exec('CREATE VIRTUAL TABLE foods USING fts5 (name)');
  const tables = () => db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY rowid").all();
  assert.ok(tables().some((t) => t.name === 'foods_data'));
  db.exec(drop(tables()));
  assert.deepEqual(tables(), []);
});
