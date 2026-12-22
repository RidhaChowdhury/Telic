import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';

/**
 * Google sign-in for the Google Health API, on the phone only: nothing goes
 * through Telic's server. It uses an iOS OAuth client, which has no secret, so
 * the client id may ship in the app; PKCE and `state` protect the sign-in.
 * See docs/google-health.md for the Google Cloud set-up.
 */
const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
const KEY = 'telic.google-health.v1';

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

export const googleConfigured = () => CLIENT_ID.length > 0;

/** Google requires the reversed client id as the scheme, and a single slash. */
export function redirectUri(clientId: string = CLIENT_ID): string {
  return `com.googleusercontent.apps.${clientId.replace(/\.apps\.googleusercontent\.com$/, '')}:/oauth2redirect`;
}

export async function googleConnection(): Promise<GoogleConnection> {
  if (!googleConfigured()) return 'not-set-up';
  const saved = await SecureStore.getItemAsync(KEY);
  if (!saved) return 'off';
  return saved === EXPIRED ? 'expired' : 'on';
}

/** Kept in the iPhone's keychain, on this phone only: not in backups, not on a new phone. */
const save = (value: string) =>
  SecureStore.setItemAsync(KEY, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });

async function requestToken(fields: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as TokenResponse;
  if (body.error === 'invalid_grant') throw new SignInExpired();
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed (${body.error ?? res.status}).`);
  access = { token: body.access_token, until: Date.now() + (body.expires_in ?? 0) * 1000 - EARLY_MS };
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
  if (!code) throw new Error(`Google sign-in failed (${answer.get('error') ?? 'no code'}).`);

  const tokens = await requestToken({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirect,
  });
  // Google lets people untick a permission and still finish.
  if (!tokens.scope?.split(' ').includes(HRV_SCOPE)) {
    access = null;
    throw new Error('Google Health was not allowed. Connect again and leave the health box ticked.');
  }
  if (!tokens.refresh_token) throw new Error('Google did not return a lasting sign-in. Try again.');
  await save(tokens.refresh_token);
  return true;
}

async function renew(): Promise<string> {
  const saved = await SecureStore.getItemAsync(KEY);
  if (!saved || saved === EXPIRED) throw new SignInExpired();
  try {
    const t = await requestToken({ grant_type: 'refresh_token', refresh_token: saved });
    if (t.refresh_token) await save(t.refresh_token);
    return t.access_token!;
  } catch (error) {
    if (error instanceof SignInExpired) await save(EXPIRED);
    throw error;
  }
}

/** A working access token. Requests made at the same time share one renewal. */
export async function accessToken(): Promise<string> {
  if (access && access.until > Date.now()) return access.token;
  renewing ??= renew().finally(() => {
    renewing = null;
  });
  return renewing;
}

/** Forgets the sign-in on this phone, and tells Google to end it when online. */
export async function disconnectGoogle(): Promise<void> {
  const saved = await SecureStore.getItemAsync(KEY);
  access = null;
  await SecureStore.deleteItemAsync(KEY);
  if (!saved || saved === EXPIRED) return;
  await fetch(REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: saved }).toString(),
  }).catch(() => undefined);
}
