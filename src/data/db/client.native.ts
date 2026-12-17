import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import { migrate, type SyncDb } from './migrations';
import { schema } from './schema';

let db: SyncDb | null = null;

/** The on-phone database, opened and migrated on first use. */
export function getDb(): SyncDb | null {
  if (!db) {
    const client = drizzle(openDatabaseSync('telic.db'), { schema });
    migrate(client);
    db = client;
  }
  return db;
}
