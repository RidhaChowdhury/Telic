import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Client for the Telic backend (server/, Cloudflare Workers + D1).
 *
 * The phone is the source of truth in v1: everything works offline and the
 * backend is a backup plus the future home of the coach. Until the Worker is
 * deployed, EXPO_PUBLIC_API_URL is unset and every call here is a no-op.
 *
 * Auth is an anonymous device token: no account, no email. POST /v1/devices
 * returns a random token that the phone keeps.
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
