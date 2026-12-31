import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * A "Delete everything" that has not ended. 'started': the request may be on its way, or the app was closed during it.
 * 'unfinished': part of it may be done on the server. Either way nothing is sent until the person says yes again.
 */
export type Deleting = 'started' | 'unfinished' | null;

const KEY = 'telic.deleting.v1';

export async function readDeleting(): Promise<Deleting> {
  try {
    return ((await AsyncStorage.getItem(KEY)) as Deleting) ?? null;
  } catch {
    return null;
  }
}

export const keepDeleting = (state: Deleting): Promise<void> =>
  state === null ? AsyncStorage.removeItem(KEY) : AsyncStorage.setItem(KEY, state);
