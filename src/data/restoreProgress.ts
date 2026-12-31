import AsyncStorage from '@react-native-async-storage/async-storage';

import { joinPages, NOTHING_READ, type RestorePage } from '@/domain/restore';

/**
 * The pages of a restore that has not finished, so that one that stops goes on where it was, also after the app was
 * closed. AsyncStorage is left out of an iCloud backup of the phone. A page each, so a long log is not written over and over.
 */
const KEY = 'telic.restore.v1';
/** Older than this, what was read may no longer be what the server holds, so it starts again. */
const KEEP_MS = 24 * 60 * 60 * 1000;

interface Index {
  readonly startedAt: number;
  readonly pages: number;
}

const pageKey = (i: number) => `${KEY}.${i}`;

async function index(): Promise<Index | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Index) : null;
  } catch {
    return null;
  }
}

/** What was read so far, and how many pages that is. */
export async function readProgress(): Promise<{ read: RestorePage; pages: number }> {
  const nothing = { read: NOTHING_READ, pages: 0 };
  const kept = await index();
  if (!kept) return nothing;
  try {
    if (Date.now() - kept.startedAt > KEEP_MS) throw new Error('Too old');
    let read = NOTHING_READ;
    for (let i = 0; i < kept.pages; i += 1) {
      const page = await AsyncStorage.getItem(pageKey(i));
      if (!page) throw new Error('A page is missing');
      read = joinPages(read, JSON.parse(page) as RestorePage);
    }
    return { read, pages: kept.pages };
  } catch {
    await clearProgress();
    return nothing;
  }
}

/** Keeps page number `i`, only right after the ones before it: a gap would skip records for good. */
export async function keepPage(i: number, page: RestorePage): Promise<void> {
  try {
    const kept = await index();
    if ((kept?.pages ?? 0) !== i) return;
    await AsyncStorage.setItem(pageKey(i), JSON.stringify(page));
    await AsyncStorage.setItem(KEY, JSON.stringify({ startedAt: kept?.startedAt ?? Date.now(), pages: i + 1 }));
  } catch {
    // A full phone. The restore goes on, and one that stops starts again.
  }
}

export async function clearProgress(): Promise<void> {
  try {
    const kept = await index();
    await AsyncStorage.removeItem(KEY);
    for (let i = 0; i <= (kept?.pages ?? 0); i += 1) await AsyncStorage.removeItem(pageKey(i));
  } catch {
    // Read again next time, and thrown away then when it is old.
  }
}
