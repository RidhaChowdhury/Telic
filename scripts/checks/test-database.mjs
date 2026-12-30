#!/usr/bin/env node
/**
 * Keeps the test server's database honest. D1 remembers a migration by its name only, so one that is edited after it
 * ran is never run again, and says nothing. A walk would then fail an hour later for no visible reason.
 * The deploy job runs this in server/, and only against telic-staging, which never holds a real person's data.
 *
 *   node ../scripts/checks/test-database.mjs before   stops when a migration that already ran has changed
 *   node ../scripts/checks/test-database.mjs after    writes down what ran
 *   node ../scripts/checks/test-database.mjs reset    empties the database, so every migration runs again
 *
 * D1_AT=--local tries it on wrangler's local copy.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MADE = 'CREATE TABLE IF NOT EXISTS test_files (name TEXT PRIMARY KEY NOT NULL, hash TEXT NOT NULL)';

/** @returns {{name:string,hash:string}[]} */
export const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((name) => ({ name, hash: createHash('sha256').update(readFileSync(join(dir, name))).digest('hex') }))
    : [];

/** Names of the files that ran in another form than they have now. */
export const changed = (now, ran) => now.filter((f) => ran.some((r) => r.name === f.name && r.hash !== f.hash)).map((f) => f.name);

const quote = (s) => `'${s.replaceAll("'", "''")}'`;
export const record = (now) => [MADE, ...now.map((f) => `INSERT INTO test_files (name, hash) VALUES (${quote(f.name)}, ${quote(f.hash)}) ON CONFLICT (name) DO UPDATE SET hash = excluded.hash`)].join('; ');
/**
 * Children go before their parents, which are made first, so the newest table is dropped first. A search table owns
 * the tables named after it, and only it may drop them.
 * @param {{name:string,sql:string|null}[]} tables in the order they were made
 */
export function drop(tables) {
  const search = tables.filter((t) => /^\s*CREATE VIRTUAL TABLE/i.test(t.sql ?? '')).map((t) => `${t.name}_`);
  const own = tables.map((t) => t.name).filter((n) => !search.some((s) => n.startsWith(s)));
  return ['PRAGMA defer_foreign_keys = on', ...own.reverse().map((n) => `DROP TABLE IF EXISTS "${n.replaceAll('"', '""')}"`)].join('; ');
}

function sql(command) {
  const args = ['-y', process.env.WRANGLER || 'wrangler@4.177.0', 'd1', 'execute', 'telic-staging', '--env', 'staging', process.env.D1_AT || '--remote', '--yes', '--json', '--command', command];
  const out = JSON.parse(execFileSync('npx', args, { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'inherit'] }));
  return out.at(-1).results;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const now = files('migrations');
  if (process.argv[2] === 'before') {
    const bad = changed(now, sql(`${MADE}; SELECT name, hash FROM test_files`));
    if (bad.length) {
      console.error(`::error::${bad.join(', ')} already ran on the test database and has changed since, so the change would never run. Put it in a new file, or start this workflow by hand on the same branch with "reset" ticked.`);
      process.exit(1);
    }
  } else if (process.argv[2] === 'after') sql(record(now));
  else if (process.argv[2] === 'reset') {
    const tables = sql("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY rowid");
    if (tables.length) sql(drop(tables));
    console.log(`Emptied the test database: ${tables.length} tables.`);
  } else {
    console.error('Say before, after or reset.');
    process.exit(2);
  }
}
