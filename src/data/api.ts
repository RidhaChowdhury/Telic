import AsyncStorage from '@react-native-async-storage/async-storage';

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
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
const TOKEN_KEY = 'telic.device-token.v1';

export const backendConfigured = () => API_URL.length > 0;

async function token(): Promise<string | null> {
  if (!backendConfigured()) return null;
  const saved = await AsyncStorage.getItem(TOKEN_KEY);
  if (saved) return saved;
  const res = await fetch(`${API_URL}/v1/devices`, { method: 'POST' });
  if (!res.ok) throw new Error(`Register failed: ${res.status}`);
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
  const t = await token();
  if (!t) return false;
  const res = await fetch(`${API_URL}/v1/auth/apple`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ identityToken, name }),
  });
  return res.ok;
}

export interface Change {
  readonly id: string;
  readonly deleted: boolean;
  readonly body: unknown;
}

/** Pushes changes; resolves with the ids the server accepted. */
export async function pushChanges(changes: readonly Change[]): Promise<string[]> {
  const t = await token();
  if (!t || changes.length === 0) return [];
  const res = await fetch(`${API_URL}/v1/entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ changes }),
  });
  if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
  const { accepted } = (await res.json()) as { accepted: string[] };
  return accepted;
}

/** Everything this person has synced, from every linked phone. Empty with no backend. */
export async function pullEntries(): Promise<{ id: string; body: unknown }[]> {
  const t = await token();
  if (!t) return [];
  const res = await fetch(`${API_URL}/v1/entries`, { headers: { Authorization: `Bearer ${t}` } });
  if (!res.ok) throw new Error(`Restore failed: ${res.status}`);
  return ((await res.json()) as { entries: { id: string; body: unknown }[] }).entries;
}

/** Coach chat is a Pro feature and stubbed in v1: the server answers 501. */
export async function sendCoachMessage(text: string): Promise<{ reply: string } | { unavailable: true }> {
  const t = await token().catch(() => null);
  if (!t) return { unavailable: true };
  const res = await fetch(`${API_URL}/v1/coach/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) return { unavailable: true };
  return (await res.json()) as { reply: string };
}
