import AsyncStorage from '@react-native-async-storage/async-storage';

import { EMPTY_LOG, hydrate, type LogState } from '@/data/logModel';

import { getDb } from './db/client';
import { openLog } from './db/damaged';
import { eraseLog, isEmpty, writeChanges } from './db/logRepo';
import type { SyncDb } from './db/migrations';
import { LogProblem } from './db/problem';

export { LogProblem } from './db/problem';

/** The old single-blob store. Kept after the move to SQLite so the move can be undone. */
const LEGACY_KEY = 'telic.log.v1';

export interface LogPersistence {
  /** Rejects with a LogProblem when the log is there and cannot be used. It may be asked again. */
  load: () => Promise<LogState>;
  /** Save `next`; only what changed since the last load or save is written. Refuses until a load has worked. */
  save: (next: LogState) => Promise<void>;
  /**
   * Takes everything out of the store. The log in the database is gone by the time this returns, so no save that was
   * waiting can put any of it back.
   */
  erase: () => Promise<void>;
}

/**
 * On the phone the log lives in SQLite. The first launch after this update
 * copies the old AsyncStorage blob in once. The web, and an app without the
 * SQLite module, keep using AsyncStorage.
 */
export function createLogPersistence(): LogPersistence {
  let store: Store | null = null;
  let saved: LogState | null = null;
  return {
    async load() {
      try {
        store ??= openStore();
        saved = await store.read();
        return saved;
      } catch (error) {
        throw error instanceof LogProblem ? error : new LogProblem('open', error);
      }
    },
    async save(next) {
      if (!store || !saved) throw new Error('The log was not read yet, so saving would write over it');
      await store.write(saved, next);
      saved = next;
    },
    erase() {
      store ??= openStore();
      saved = EMPTY_LOG;
      return store.erase();
    },
  };
}

interface Store {
  read: () => Promise<LogState>;
  write: (before: LogState, next: LogState) => Promise<void>;
  erase: () => Promise<void>;
}

function openStore(): Store {
  let db: SyncDb | null = null;
  try {
    db = getDb();
  } catch (error) {
    // The log is in a database that does not open. Starting an empty one beside it would hide it.
    if (error instanceof LogProblem) throw error;
    console.warn('SQLite unavailable, keeping the log in AsyncStorage', error);
  }
  return db ? sqliteStore(db) : asyncStore;
}

const sqliteStore = (db: SyncDb): Store => ({
  async read() {
    if (isEmpty(db)) writeChanges(db, EMPTY_LOG, await asyncStore.read());
    return openLog(db);
  },
  write: async (before, next) => writeChanges(db, before, next),
  erase() {
    eraseLog(db);
    // Else the copy of the first builds, kept until now, would be read into the empty database at the next start.
    return AsyncStorage.removeItem(LEGACY_KEY);
  },
});

const asyncStore: Store = {
  async read() {
    const raw = await AsyncStorage.getItem(LEGACY_KEY);
    return hydrate(raw ? JSON.parse(raw) : null);
  },
  write: (_, next) => AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(next)),
  erase: () => AsyncStorage.removeItem(LEGACY_KEY),
};
