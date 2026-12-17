import type * as DrizzleExpoSqlite from 'drizzle-orm/expo-sqlite';
import type * as ExpoSqlite from 'expo-sqlite';

import { migrate, type SyncDb } from './migrations';
import { schema } from './schema';

let db: SyncDb | null = null;

/**
 * The on-phone database, opened and migrated on first use.
 *
 * expo-sqlite is required here, not imported at the top: its JS throws as soon as it
 * loads if the native module is missing (an app binary built before expo-sqlite was
 * added). A top-level import would throw while the root layout loads and take every
 * route down with it. Loaded here, the error reaches createLogPersistence, which falls
 * back to AsyncStorage.
 */
export function getDb(): SyncDb | null {
  if (!db) {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { openDatabaseSync } = require('expo-sqlite') as typeof ExpoSqlite;
    const { drizzle } = require('drizzle-orm/expo-sqlite') as typeof DrizzleExpoSqlite;
    /* eslint-enable @typescript-eslint/no-require-imports */
    const client = drizzle(openDatabaseSync('telic.db'), { schema });
    migrate(client);
    db = client;
  }
  return db;
}
