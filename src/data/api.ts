import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import type { z } from 'zod';

import type { Me, PushResponse } from '@/contracts/api/payloads';
import type { Consent } from '@/contracts/consent';

/**
 * Client for the Telic backend (server/, Cloudflare Workers + D1).
 *
 * The phone is the source of truth in v1: everything works offline and the
 * backend is a backup plus the future home of the coach. Until the Worker is
 * deployed, EXPO_PUBLIC_API_URL is unset and every call here is a no-op.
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

export interface Change {
  readonly id: string;
  readonly deleted: boolean;
  readonly body: unknown;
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

/** Pushes changes the person said yes to; resolves with what the server took and what it handed back. */
export async function pushChanges(
  changes: readonly Change[],
): Promise<{ accepted: readonly string[]; invalid: NonNullable<z.infer<typeof PushResponse>['invalid']> }> {
  if (changes.length === 0) return { accepted: [], invalid: [] };
  const t = await registeredToken();
  if (!t) return { accepted: [], invalid: [] };
  const res = await fetch(`${API_URL}/v1/entries`, { method: 'POST', headers: headers(t), body: JSON.stringify({ changes }) });
  if (!res.ok) throw new Error(`Could not back up: ${res.status}`);
  const { accepted, invalid = [] } = (await res.json()) as z.infer<typeof PushResponse>;
  return { accepted, invalid };
}

interface Pulled {
  readonly entries: readonly { id: string; body: unknown }[];
  /** Missing from a server before release 1. */
  readonly deleted?: readonly string[];
}

async function pull(): Promise<Pulled> {
  const t = await savedToken();
  if (!t) return { entries: [] };
  const res = await fetch(`${API_URL}/v1/entries`, { headers: headers(t) });
  if (!res.ok) throw new Error(`Could not restore: ${res.status}`);
  return (await res.json()) as Pulled;
}

/** Everything this person has synced, from every linked phone. Empty with no backend, or when this phone never signed in. */
export const pullEntries = async () => (await pull()).entries;

/** The id of every record the server knows of this person, also of those that were deleted. */
export async function knownIds(): Promise<readonly string[]> {
  const { entries, deleted = [] } = await pull();
  return [...entries.map((e) => e.id), ...deleted];
}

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
