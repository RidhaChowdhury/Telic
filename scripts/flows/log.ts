/**
 * The log of the web phone as the database file a real phone has, and back, by the app's own reader and writer.
 *   tsx scripts/flows/log.ts to-file <telic.db>     takes what the web app stored on stdin
 *   tsx scripts/flows/log.ts from-file <telic.db>   prints what the web app would store
 */
import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';

import { openLog, update } from '@/data/db/damaged';
import { writeChanges } from '@/data/db/logRepo';
import type { SyncDb } from '@/data/db/migrations';
import { schema } from '@/data/db/schema';
import { EMPTY_LOG, hydrate } from '@/data/logModel';

const [way, file] = process.argv.slice(2);
if (!file || !['to-file', 'from-file'].includes(way ?? '')) throw new Error('Say to-file or from-file, and which file.');
const db = drizzle(new Database(file), { schema }) as unknown as SyncDb;
update(db);
if (way === 'to-file') writeChanges(db, EMPTY_LOG, hydrate(JSON.parse(readFileSync(0, 'utf8') || 'null')));
else process.stdout.write(JSON.stringify(openLog(db)));
