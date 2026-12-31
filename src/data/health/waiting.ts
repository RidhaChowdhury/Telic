import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Waiting } from '@/domain/health/writes';

/** Ids only, no numbers. They stay on this phone, since every phone has an Apple Health of its own. */
const KEY = 'telic.healthWaiting.v1';

export async function loadWaiting(): Promise<Waiting> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Waiting) : {};
  } catch {
    // Without the list a change can be missed. Nothing can be written twice.
    return {};
  }
}

export const saveWaiting = (waiting: Waiting): Promise<void> => AsyncStorage.setItem(KEY, JSON.stringify(waiting));
