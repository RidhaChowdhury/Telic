/**
 * An app binary built before expo-sqlite was added has no ExpoSQLite native module,
 * and expo-sqlite throws as soon as it loads. That must cost us SQLite, not the app:
 * loading the phone client must not throw, and the log falls back to AsyncStorage.
 */
import { EMPTY_LOG } from '@/state/logStore';

// ts-jest hoists these jest.mock calls above the import.
jest.mock('expo-sqlite', () => {
  throw new Error("Cannot find native module 'ExpoSQLite'");
});
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Use the phone client (Metro picks client.native.ts on iOS; Jest would pick client.ts).
jest.mock('../client', () => jest.requireActual('../client.native'));

describe('missing ExpoSQLite native module', () => {
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('loading the phone client does not throw', () => {
    expect(() => jest.requireActual('../client.native')).not.toThrow();
  });

  it('getDb throws the native error, so callers can fall back', () => {
    const { getDb } = jest.requireActual('../client.native') as typeof import('../client.native');
    expect(() => getDb()).toThrow("Cannot find native module 'ExpoSQLite'");
  });

  it('the log falls back to AsyncStorage and round-trips', async () => {
    const { createLogPersistence } = jest.requireActual('../../logPersistence') as typeof import('../../logPersistence');
    const store = createLogPersistence();
    expect(await store.load()).toEqual(EMPTY_LOG);

    const next = { ...EMPTY_LOG, profile: { ...EMPTY_LOG.profile, heightCm: 180 } };
    await store.save(next);
    expect((await createLogPersistence().load()).profile.heightCm).toBe(180);
    expect(console.warn).toHaveBeenCalledWith('SQLite unavailable, keeping the log in AsyncStorage', expect.any(Error));
  });
});
