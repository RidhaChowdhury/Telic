import type * as DrizzleExpoSqlite from 'drizzle-orm/expo-sqlite';
import type * as ExpoSqlite from 'expo-sqlite';

import { update } from './damaged';
import type { SyncDb } from './migrations';
import { LogProblem } from './problem';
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
 *
 * A database that is there but does not open, or cannot be updated, is a LogProblem. The
 * log is in it, so nothing may stand in for it.
 */
export function getDb(): SyncDb | null {
  if (!db) {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { openDatabaseSync } = require('expo-sqlite') as typeof ExpoSqlite;
    const { drizzle } = require('drizzle-orm/expo-sqlite') as typeof DrizzleExpoSqlite;
    /* eslint-enable @typescript-eslint/no-require-imports */
    const file = trying('open', () => openDatabaseSync('telic.db'));
    const client = drizzle(file, { schema });
    try {
      trying('update', () => update(client));
    } catch (problem) {
      // Asked for again after some space was made, it starts afresh.
      try {
        file.closeSync();
      } catch {
        // Why the update stopped is what counts. Any other error would open an empty log beside this one.
      }
      throw problem;
    }
    db = client;
  }
  return db;
}

function trying<T>(what: LogProblem['what'], work: () => T): T {
  try {
    return work();
  } catch (error) {
    throw new LogProblem(what, error);
  }
}
