import AsyncStorage from '@react-native-async-storage/async-storage';

import { carryWater, EMPTY_LOG, hydrate, type LogState } from '@/state/logStore';

import { getDb } from './db/client';
import { isEmpty, loadLog, writeChanges } from './db/logRepo';
import type { SyncDb } from './db/migrations';

/** The old single-blob store. Kept after the move to SQLite so the move can be undone. */
const LEGACY_KEY = 'telic.log.v1';

export interface LogPersistence {
  load: () => Promise<LogState>;
  /** Save `next`; only what changed since the last load or save is written. */
  save: (next: LogState) => Promise<void>;
}

/**
 * On the phone the log lives in SQLite. The first launch after this update
 * copies the old AsyncStorage blob in once. Web, and any phone where SQLite
 * fails to open, keep using AsyncStorage.
 */
export function createLogPersistence(): LogPersistence {
  let db: SyncDb | null = null;
  try {
    db = getDb();
  } catch (error) {
    console.warn('SQLite unavailable, keeping the log in AsyncStorage', error);
    db = null;
  }
  return db ? sqlitePersistence(db) : asyncStoragePersistence();
}

function sqlitePersistence(db: SyncDb): LogPersistence {
  let saved: LogState = EMPTY_LOG;
  return {
    async load() {
      if (isEmpty(db)) {
        const raw = await AsyncStorage.getItem(LEGACY_KEY).catch(() => null);
        const imported = hydrate(raw ? JSON.parse(raw) : null);
        writeChanges(db, EMPTY_LOG, imported);
      }
      saved = loadLog(db);
      // `saved` stays what is on disk, so the next save writes the carried drinks and the emptied counter together.
      return carryWater(saved);
    },
    async save(next) {
      writeChanges(db, saved, next);
      saved = next;
    },
  };
}

function asyncStoragePersistence(): LogPersistence {
  return {
    async load() {
      const raw = await AsyncStorage.getItem(LEGACY_KEY);
      return carryWater(hydrate(raw ? JSON.parse(raw) : null));
    },
    async save(next) {
      await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(next));
    },
  };
}
