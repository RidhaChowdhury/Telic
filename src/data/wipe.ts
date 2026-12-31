import AsyncStorage from '@react-native-async-storage/async-storage';

import { disconnectGoogle } from './googleAuth';

/**
 * Everything Telic keeps beside the log: the token, the account, the settings, what waits for Apple Health and the
 * Google sign-in in the keychain. What is in Apple Health belongs to the person and stays there.
 */
export async function wipeBesideTheLog(): Promise<void> {
  // A keychain that cannot be read now must not keep the rest.
  await disconnectGoogle().catch(() => undefined);
  await AsyncStorage.clear();
}
