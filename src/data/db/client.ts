import type { SyncDb } from './migrations';

/**
 * Web and tests have no on-device SQLite here, so the log stays in
 * AsyncStorage there. The phone build picks up client.native.ts instead.
 */
export function getDb(): SyncDb | null {
  return null;
}
