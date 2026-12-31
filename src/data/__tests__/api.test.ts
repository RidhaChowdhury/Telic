/** Which calls may make this phone known to the server. */
const store = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
  },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' }, platform: { ios: { buildNumber: '42' } } },
}));

const calls: { path: string; app: string | undefined }[] = [];
const answer: Record<string, unknown> = {
  '/v1/devices': { token: 't' },
  '/v1/entries': { accepted: ['water:a'], entries: [] },
  '/v1/consents': { consents: [] },
};
const load = async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.test';
  global.fetch = (async (url: string, init?: RequestInit) => {
    const path = url.replace('https://api.test', '');
    calls.push({ path, app: (init?.headers as Record<string, string> | undefined)?.['X-Telic-App'] });
    return { ok: true, status: 200, json: async () => answer[path] };
  }) as unknown as typeof fetch;
  return import('../api');
};
const no = [{ kind: 'food' as const, granted: false, at: '2026-12-16T10:00:00.000Z', wording: 'x' }];

beforeEach(() => {
  store.clear();
  calls.length = 0;
});

describe('a phone the server never met', () => {
  it('stays unknown for a coach message, a restore and a no', async () => {
    const api = await load();
    expect(await api.sendCoachMessage('hi', true)).toEqual({ unavailable: true });
    expect(await api.pullEntries('0')).toEqual({ entries: [], deleted: [], cursor: '0', more: false });
    expect(await api.putConsents(no, false)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('becomes known for a sync, and every call names the build', async () => {
    const api = await load();
    const sent = await api.pushChanges([{ id: 'water:a', deleted: false, body: {} }]);
    expect(sent).toEqual({ accepted: ['water:a'], versions: {}, stale: [], invalid: [] });
    await api.putConsents(no, false);
    expect(calls).toEqual(['/v1/devices', '/v1/entries', '/v1/consents'].map((path) => ({ path, app: '1.0.0 (42)' })));
  });
});

it('a coach message without a yes is not sent, even from a known phone', async () => {
  const api = await load();
  store.set('telic.device-token.v1', 't');
  expect(await api.sendCoachMessage('hi', false)).toEqual({ unavailable: true });
  expect(calls).toEqual([]);
});

it('reads a page after a place, and says where the next one starts', async () => {
  const api = await load();
  store.set('telic.device-token.v1', 't');
  const entry = { id: 'water:a', body: {}, updatedAt: '2026-12-16T10:00:00.000Z', version: 2 };
  answer['/v1/entries?since=7&limit=500'] = { entries: [entry], deleted: ['water:b'], cursor: '9', more: true };
  expect(await api.pullEntries('7')).toEqual({ entries: [entry], deleted: ['water:b'], cursor: '9', more: true });
  expect(calls.map((c) => c.path)).toEqual(['/v1/entries?since=7&limit=500']);
});
