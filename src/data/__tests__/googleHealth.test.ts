import { dayKey } from '@/domain/dates';

const store = new Map<string, string>();
const mockOpen = jest.fn();

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (k: string) => store.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void store.set(k, v),
  deleteItemAsync: async (k: string) => void store.delete(k),
}));
jest.mock('expo-crypto', () => {
  const { createHash, randomBytes } = jest.requireActual<typeof import('crypto')>('crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { BASE64: 'base64' },
    getRandomBytes: (n: number) => new Uint8Array(randomBytes(n)),
    digestStringAsync: async (_: string, s: string) => createHash('sha256').update(s).digest('base64'),
  };
});
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: (...a: unknown[]) => mockOpen(...a) }));

const ID = '123-abc.apps.googleusercontent.com';
const KEY = 'telic.google-health.v1';
const mockFetch = jest.fn();

/** Fresh modules each time: the access token is remembered in memory. */
function load() {
  jest.resetModules();
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = ID;
  return {
    auth: jest.requireActual<typeof import('../googleAuth')>('../googleAuth'),
    health: jest.requireActual<typeof import('../googleHealth')>('../googleHealth'),
  };
}

const reply = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});
const night = (day: number, value: number, platform = 'FITBIT') => ({
  dataSource: { platform },
  dailyHeartRateVariability: { date: { year: 2026, month: 12, day }, averageHeartRateVariabilityMilliseconds: value },
});
const sentTo = (part: string) => mockFetch.mock.calls.filter(([url]) => String(url).includes(part));

beforeEach(() => {
  store.clear();
  mockOpen.mockReset();
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('HRV from Google Health', () => {
  it('gives each night one reading on its own date', () => {
    const [s] = load().health.hrvSamples({ dataPoints: [night(20, 41.5)] });
    expect(s!.value).toBe(41.5);
    expect(dayKey(s!.at)).toBe('2026-12-20');
  });

  it('drops HRV copied in from phones, and points with no value or date', () => {
    const { hrvSamples } = load().health;
    expect(hrvSamples({ dataPoints: [night(1, 50, 'HEALTH_KIT'), night(2, 50, 'HEALTH_CONNECT'), night(3, 0)] })).toEqual([]);
    expect(hrvSamples({ dataPoints: [{ dailyHeartRateVariability: { averageHeartRateVariabilityMilliseconds: 40 } }] })).toEqual([]);
    expect(hrvSamples({})).toEqual([]);
  });

  it('follows pages and asks only from the start date', async () => {
    store.set(KEY, 'refresh');
    mockFetch
      .mockResolvedValueOnce(reply({ access_token: 'a', expires_in: 3600 }))
      .mockResolvedValueOnce(reply({ dataPoints: [night(20, 40)], nextPageToken: 'p2' }))
      .mockResolvedValueOnce(reply({ dataPoints: [night(19, 42)] }));
    const out = await load().health.fetchHrv(new Date(2026, 11, 1));
    expect(out.map((s) => s.value)).toEqual([40, 42]);
    const pages = sentTo('/dataPoints').map(([url]) => new URL(String(url)).searchParams);
    expect(pages[0]!.get('filter')).toBe('daily_heart_rate_variability.date >= "2026-12-01"');
    expect(pages[1]!.get('pageToken')).toBe('p2');
    expect(sentTo('/token')).toHaveLength(1);
  });

  it('gives no HRV instead of failing the load when offline', async () => {
    store.set(KEY, 'refresh');
    mockFetch.mockRejectedValue(new Error('offline'));
    const { health, auth } = load();
    const raw = await new health.GoogleHealthSource().fetch({ start: new Date(), end: new Date() });
    expect(raw.hrv).toEqual([]);
    expect(await auth.googleConnection()).toBe('on');
  });
});

describe('Google sign-in', () => {
  const approve = (extra = '') =>
    mockOpen.mockImplementation(async (url: string, redirect: string) => ({
      type: 'success',
      url: `${redirect}?state=${new URL(url).searchParams.get('state')}&code=c0de${extra}`,
    }));

  it('stores the lasting sign-in and proves itself with PKCE, sending no secret', async () => {
    const { auth } = load();
    approve();
    mockFetch.mockResolvedValue(reply({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: auth.HRV_SCOPE }));
    expect(await auth.signInWithGoogle()).toBe(true);
    expect(store.get(KEY)).toBe('r');
    const asked = new URL(mockOpen.mock.calls[0][0]).searchParams;
    expect(asked.get('redirect_uri')).toBe('com.googleusercontent.apps.123-abc:/oauth2redirect');
    const sent = new URLSearchParams(mockFetch.mock.calls[0][1].body);
    const { createHash } = jest.requireActual<typeof import('crypto')>('crypto');
    expect(createHash('sha256').update(sent.get('code_verifier')!).digest('base64url')).toBe(asked.get('code_challenge'));
    expect(sent.has('client_secret')).toBe(false);
  });

  it('stops when the answer is not for this request', async () => {
    mockOpen.mockResolvedValue({ type: 'success', url: 'com.googleusercontent.apps.123-abc:/oauth2redirect?state=other&code=x' });
    await expect(load().auth.signInWithGoogle()).rejects.toThrow('could not be checked');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keeps nothing when the person closes the page or unticks the permission', async () => {
    const { auth } = load();
    mockOpen.mockResolvedValue({ type: 'cancel' });
    expect(await auth.signInWithGoogle()).toBe(false);
    approve();
    mockFetch.mockResolvedValue(reply({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'openid' }));
    await expect(auth.signInWithGoogle()).rejects.toThrow('not allowed');
    expect(store.size).toBe(0);
  });

  it('says the sign-in ended when Google refuses the renewal', async () => {
    store.set(KEY, 'old');
    mockFetch.mockResolvedValue(reply({ error: 'invalid_grant' }, 400));
    const { auth, health } = load();
    await expect(auth.accessToken()).rejects.toThrow('has ended');
    expect(await auth.googleConnection()).toBe('expired');
    expect(await new health.GoogleHealthSource().isAvailable()).toBe(false);
  });

  it('shares one renewal between requests made together', async () => {
    store.set(KEY, 'r');
    mockFetch.mockResolvedValue(reply({ access_token: 'a', expires_in: 3600 }));
    const { auth } = load();
    expect(await Promise.all([auth.accessToken(), auth.accessToken()])).toEqual(['a', 'a']);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('disconnects on the phone even when Google cannot be reached', async () => {
    store.set(KEY, 'r');
    mockFetch.mockRejectedValue(new Error('offline'));
    const { auth } = load();
    await auth.disconnectGoogle();
    expect(await auth.googleConnection()).toBe('off');
    expect(sentTo('/revoke')).toHaveLength(1);
  });
});
