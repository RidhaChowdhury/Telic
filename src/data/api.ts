import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import type { z } from 'zod';

import type { Me, PullResponse, PushRequest, PushResponse } from '@/contracts/api/payloads';
import type { Consent } from '@/contracts/consent';

/**
 * Client for the Telic backend (server/, Cloudflare Workers + D1).
 *
 * Everything works offline from the phone's own database. The backend is a
 * backup, and what the person's phones hear each other's edits through. Without
 * EXPO_PUBLIC_API_URL every call here does nothing.
 *
 * Every phone gets a random device token (POST /v1/devices). Sign in with
 * Apple then links the device to a person (POST /v1/auth/apple), so a new
 * phone signed in to the same Apple ID gets the same data back.
 *
 * A phone makes itself known only when somebody taps sign in, or for a sync
 * they said yes to. Everything else uses the token it has, or does nothing.
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
const TOKEN_KEY = 'telic.device-token.v1';
/** The most records the server gives at once. */
const PULL_PAGE = 500;

export const backendConfigured = () => API_URL.length > 0;

/** Which build is asking. The server treats a call without it as one from before the backup question. */
const APP = `${Constants.expoConfig?.version ?? '0'} (${Constants.platform?.ios?.buildNumber ?? '0'})`;
const headers = (token?: string) => ({
  'Content-Type': 'application/json',
  'X-Telic-App': APP,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

async function savedToken(): Promise<string | null> {
  return backendConfigured() ? AsyncStorage.getItem(TOKEN_KEY) : null;
}

/** Only for a tapped sign-in, or a sync with a stored yes. */
async function registeredToken(): Promise<string | null> {
  const saved = await savedToken();
  if (saved || !backendConfigured()) return saved;
  const res = await fetch(`${API_URL}/v1/devices`, { method: 'POST', headers: headers() });
  if (!res.ok) throw new Error(`Could not register this phone: ${res.status}`);
  const { token: t } = (await res.json()) as { token: string };
  await AsyncStorage.setItem(TOKEN_KEY, t);
  return t;
}

/**
 * Links this phone to a person: the server checks Apple's identity token
 * (signature, audience, expiry) and moves this device's entries to the account.
 * Resolves false when there is no backend yet.
 */
export async function linkAppleAccount(identityToken: string, name: string | null): Promise<boolean> {
  const t = await registeredToken();
  if (!t) return false;
  const res = await fetch(`${API_URL}/v1/auth/apple`, {
    method: 'POST',
    headers: headers(t),
    body: JSON.stringify({ identityToken, name }),
  });
  return res.ok;
}

/**
 * Tells the server what the person said yes or no to, and resolves with every answer it holds. A phone
 * the server never met has no copy there to take back, so without a yes it stays unknown.
 */
export async function putConsents(
  consents: readonly z.infer<typeof Consent>[],
  mayRegister: boolean,
): Promise<readonly z.infer<typeof Consent>[]> {
  const t = await (mayRegister ? registeredToken() : savedToken());
  if (!t || consents.length === 0) return [];
  const res = await fetch(`${API_URL}/v1/consents`, {
    method: 'PUT',
    headers: headers(t),
    body: JSON.stringify({ consents }),
  });
  if (!res.ok) throw new Error(`Could not save your answer: ${res.status}`);
  return ((await res.json()) as Partial<z.infer<typeof Me>>).consents ?? [];
}

/** Every answer the server holds for this person, from all their phones. Empty for a phone it never met. */
export async function getConsents(): Promise<readonly z.infer<typeof Consent>[]> {
  const t = await savedToken();
  if (!t) return [];
  const res = await fetch(`${API_URL}/v1/me`, { headers: headers(t) });
  if (!res.ok) throw new Error(`Could not check your answers: ${res.status}`);
  return ((await res.json()) as Partial<z.infer<typeof Me>>).consents ?? [];
}

type PushAnswer = z.infer<typeof PushResponse>;
type PullAnswer = z.infer<typeof PullResponse>;

/** Pushes changes the person said yes to; resolves with what the server took and what it handed back. */
export async function pushChanges(changes: z.infer<typeof PushRequest>['changes']): Promise<Required<PushAnswer>> {
  const nothing = { accepted: [], versions: {}, stale: [], invalid: [] };
  if (changes.length === 0) return nothing;
  const t = await registeredToken();
  if (!t) return nothing;
  const res = await fetch(`${API_URL}/v1/entries`, { method: 'POST', headers: headers(t), body: JSON.stringify({ changes }) });
  if (!res.ok) throw new Error(`Could not back up: ${res.status}`);
  const { accepted, versions = {}, stale = [], invalid = [] } = (await res.json()) as PushAnswer;
  return { accepted, versions, stale, invalid };
}

/**
 * What changed on the server after a place in this person's history, from every linked phone. '0' is the start. Empty
 * with no backend, or when this phone never signed in.
 */
export async function pullEntries(
  since: string,
): Promise<Pick<PullAnswer, 'entries'> & { deleted: readonly string[]; cursor: string; more: boolean }> {
  const t = await savedToken();
  if (!t) return { entries: [], deleted: [], cursor: since, more: false };
  const res = await fetch(`${API_URL}/v1/entries?since=${encodeURIComponent(since)}&limit=${PULL_PAGE}`, { headers: headers(t) });
  if (!res.ok) throw new Error(`Could not read your backup: ${res.status}`);
  const { entries, deleted = [], cursor = since, more = false } = (await res.json()) as PullAnswer;
  return { entries, deleted, cursor, more };
}

/**
 * What the server says about this person: the plan and whether they are signed in. 'no_token': this phone never made
 * itself known. 'unknown': the server no longer takes its token. Throws with no answer.
 */
export async function getMe(): Promise<z.infer<typeof Me> | 'no_token' | 'unknown'> {
  const t = await savedToken();
  if (!t) return 'no_token';
  const res = await fetch(`${API_URL}/v1/me`, { headers: headers(t) });
  if (res.status === 401) return 'unknown';
  if (!res.ok) throw new Error(`Could not reach your account: ${res.status}`);
  return (await res.json()) as z.infer<typeof Me>;
}

/**
 * Deletes everything the server holds. 'done': all of it. 'gone': the account was deleted already. 'refused': nothing
 * was touched. 'unfinished': part of it may be gone, or no answer came, so nobody knows.
 */
export async function deleteAccount(appleCode: string | null): Promise<'done' | 'gone' | 'refused' | 'unfinished'> {
  const t = await savedToken();
  if (!t) return 'refused';
  try {
    const res = await fetch(`${API_URL}/v1/me`, { method: 'DELETE', headers: headers(t), body: JSON.stringify({ appleCode }) });
    if (res.ok) return 'done';
    if (res.status === 401) return 'gone';
    return res.status === 400 || res.status === 429 ? 'refused' : 'unfinished';
  } catch {
    return 'unfinished';
  }
}

/** Forgets a token the server no longer takes, so the next sign-in registers this phone anew. */
export const forgetToken = (): Promise<void> => AsyncStorage.removeItem(TOKEN_KEY);

/** Coach chat is a Pro feature and stubbed in v1: the server answers 501. Without a yes to the coach nothing is sent. */
export async function sendCoachMessage(text: string, agreed: boolean): Promise<{ reply: string } | { unavailable: true }> {
  if (!agreed) return { unavailable: true };
  const t = await savedToken().catch(() => null);
  if (!t) return { unavailable: true };
  const res = await fetch(`${API_URL}/v1/coach/chat`, {
    method: 'POST',
    headers: headers(t),
    body: JSON.stringify({ text }),
  });
  if (!res.ok) return { unavailable: true };
  return (await res.json()) as { reply: string };
}
