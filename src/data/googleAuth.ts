import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';

import { timedFetch } from './timedFetch';

/**
 * Google sign-in for the Google Health API, on the phone only: nothing goes
 * through Telic's server. It uses an iOS OAuth client, which has no secret, so
 * the client id may ship in the app; PKCE and `state` protect the sign-in.
 * See docs/google-health.md for the Google Cloud set-up.
 */
const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
const KEY = 'telic.google-health.v1';
/** The keychain outlives a deleted app and AsyncStorage does not: without this mark, a saved sign-in is from an earlier install. */
const INSTALL_KEY = 'telic.google-health.this-install.v1';

/** HRV and resting heart rate, read only. The one permission Telic asks Google for. */
export const HRV_SCOPE = 'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
/** Renew a little early, so a token cannot run out during a request. */
const EARLY_MS = 60_000;

export type GoogleConnection = 'not-set-up' | 'off' | 'on' | 'expired';

/** Google ended the sign-in (revoked, or timed out). Only signing in again helps. */
export class SignInExpired extends Error {
  constructor() {
    super('Your Google sign-in has ended. Connect again.');
  }
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

const EXPIRED = 'expired';
let access: { token: string; until: number } | null = null;
let renewing: Promise<string> | null = null;
/** Goes up on every sign-in and disconnect, so a renewal that was already running cannot undo them. */
let session = 0;

export const googleConfigured = () => CLIENT_ID.length > 0;

/** Google requires the reversed client id as the scheme, and a single slash. */
export function redirectUri(clientId: string = CLIENT_ID): string {
  return `com.googleusercontent.apps.${clientId.replace(/\.apps\.googleusercontent\.com$/, '')}:/oauth2redirect`;
}

export async function googleConnection(): Promise<GoogleConnection> {
  if (!googleConfigured()) return 'not-set-up';
  const saved = await read();
  if (!saved) return 'off';
  return saved === EXPIRED ? 'expired' : 'on';
}

async function read(): Promise<string | null> {
  const saved = await SecureStore.getItemAsync(KEY);
  if (!saved || (await AsyncStorage.getItem(INSTALL_KEY))) return saved;
  await SecureStore.deleteItemAsync(KEY);
  return null;
}

/** Kept in the iPhone's keychain, on this phone only: not in backups, not on a new phone. */
async function save(value: string): Promise<void> {
  await AsyncStorage.setItem(INSTALL_KEY, '1');
  await SecureStore.setItemAsync(KEY, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

/** After Google refuses a token that should still work: the next request gets a new one. */
export function dropAccessToken(): void {
  access = null;
}

function remember(t: TokenResponse): string {
  access = { token: t.access_token!, until: Date.now() + (t.expires_in ?? 0) * 1000 - EARLY_MS };
  return access.token;
}

async function requestToken(fields: Record<string, string>): Promise<TokenResponse> {
  const res = await timedFetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }).toString(),
  });
  let body: TokenResponse = {};
  try {
    body = JSON.parse(res.text) as TokenResponse;
  } catch {
    // Not from Google's token service, e.g. a hotel Wi-Fi page. Reported by status below.
  }
  if (body.error === 'invalid_grant') throw new SignInExpired();
  if (!res.ok || !body.access_token)
    throw new Error(`Google did not finish the sign-in (${body.error ?? res.status}). Try again.`);
  return body;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Opens Google's page. Resolves false when the person closes it or says no. */
export async function signInWithGoogle(): Promise<boolean> {
  if (!googleConfigured()) throw new Error('Google Health is not set up in this build.');
  const verifier = hex(Crypto.getRandomBytes(32));
  const state = hex(Crypto.getRandomBytes(16));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const redirect = redirectUri();
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirect,
    response_type: 'code',
    scope: HRV_SCOPE,
    state,
    code_challenge: digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    code_challenge_method: 'S256',
  });
  const result = await WebBrowser.openAuthSessionAsync(`https://accounts.google.com/o/oauth2/v2/auth?${query}`, redirect);
  if (result.type !== 'success') return false;

  const answer = new URLSearchParams(result.url.split('?')[1]?.split('#')[0] ?? '');
  if (answer.get('state') !== state) throw new Error('Google sign-in could not be checked. Try again.');
  if (answer.get('error') === 'access_denied') return false;
  const code = answer.get('code');
  if (!code) throw new Error(`Google did not finish the sign-in (${answer.get('error') ?? 'no code'}). Try again.`);

  const tokens = await requestToken({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirect,
  });
  // Google lets people untick a permission and still finish.
  if (!tokens.scope?.split(' ').includes(HRV_SCOPE)) {
    throw new Error('Google Health was not allowed. Connect again and leave the health box ticked.');
  }
  if (!tokens.refresh_token) throw new Error('Google did not return a lasting sign-in. Try again.');
  session += 1;
  renewing = null;
  await save(tokens.refresh_token);
  remember(tokens);
  return true;
}

async function renew(): Promise<string> {
  const mine = session;
  const saved = await read();
  if (!saved || saved === EXPIRED) throw new SignInExpired();
  let t: TokenResponse;
  try {
    t = await requestToken({ grant_type: 'refresh_token', refresh_token: saved });
  } catch (error) {
    if (error instanceof SignInExpired && mine === session) await save(EXPIRED);
    throw error;
  }
  if (mine !== session) throw new Error('The Google sign-in changed. Try again.');
  if (t.refresh_token) await save(t.refresh_token);
  return remember(t);
}

/** A working access token. Requests made at the same time share one renewal. */
export async function accessToken(): Promise<string> {
  if (access && access.until > Date.now()) return access.token;
  if (!renewing) {
    const mine: Promise<string> = renew().finally(() => {
      if (renewing === mine) renewing = null;
    });
    renewing = mine;
  }
  return renewing;
}

/** Forgets the sign-in on this phone, and tells Google to end it when online. */
export async function disconnectGoogle(): Promise<void> {
  session += 1;
  access = null;
  renewing = null;
  const saved = await read();
  await SecureStore.deleteItemAsync(KEY);
  if (!saved || saved === EXPIRED) return;
  await timedFetch(REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: saved }).toString(),
  }).catch(() => undefined);
}
