import AsyncStorage from '@react-native-async-storage/async-storage';

import * as AppleAuthentication from 'expo-apple-authentication';

import { linkAppleAccount } from './api';
import { clearProgress } from './restoreProgress';

/**
 * The person's Telic account: Sign in with Apple. Optional at onboarding
 * ("Not now"), needed later for backup to a new phone and for Crew.
 * The Apple user id is not a secret; the server session lives in api.ts.
 */
const KEY = 'telic.account.v1';

export interface Account {
  readonly appleUserId: string;
  readonly name: string | null;
  /** True once the server has verified Apple's token and linked this phone. */
  readonly linked: boolean;
}

export async function loadAccount(): Promise<Account | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

async function save(a: Account): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(a));
}

/**
 * Keeps the Apple identity locally first, so sign-in works offline, then asks
 * the server to verify it. Apple's identity token lasts about 10 minutes, so a
 * failed link is reported and the person can sign in again from You.
 */
export async function rememberAppleSignIn(args: {
  appleUserId: string;
  identityToken: string | null;
  name: string | null;
}): Promise<Account> {
  let linked = false;
  if (args.identityToken) {
    linked = await linkAppleAccount(args.identityToken, args.name).catch(() => false);
  }
  // Half a restore of one person must never end up in the log of another.
  if ((await loadAccount())?.appleUserId !== args.appleUserId) await clearProgress();
  const account: Account = { appleUserId: args.appleUserId, name: args.name, linked };
  await save(account);
  return account;
}

/** Shows Apple's sign-in, then links this phone. Null when the person cancels. */
export async function signInWithApple(): Promise<Account | null> {
  try {
    const c = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
    });
    const name = [c.fullName?.givenName, c.fullName?.familyName].filter(Boolean).join(' ') || null;
    return await rememberAppleSignIn({ appleUserId: c.user, identityToken: c.identityToken, name });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw e;
  }
}

/** A new one-time code, which deleting an account needs to end Sign in with Apple. Null when the person cancels. */
export async function newAppleCode(): Promise<string | null> {
  try {
    const c = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return c.authorizationCode;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw e;
  }
}
