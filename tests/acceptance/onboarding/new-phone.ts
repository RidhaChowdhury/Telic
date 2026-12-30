import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { LogAction, LogState } from '@/state/logStore';

import { PhoneDatabase } from '../data/expo-sqlite';
import { appleHealth } from '../health/health';

/**
 * The first run without its screens, on an iPhone where Telic was just installed, with an ear on everything the app asks.
 *
 * From the app it uses createLogPersistence and logReducer, which keep the log today, and one function named here, because no
 * contract names it:
 *
 *   openFirstRun({ log, dispatch }) of `@/state/firstRun`. Called each time the app opens, once the log has been read and
 *   before anything else is started. `log()` is the log as it is now, `dispatch` changes it: the same two that runSync gets.
 *   It resolves to what the screens of the first run show and call:
 *
 *     step                    where the person is:
 *                               'welcome'        Welcome
 *                               'age'            When were you born?
 *                               'stopped'        the stop screen
 *                               'health'         Apple Health
 *                               'denied'         Telic can't read Health yet
 *                               'about-you'      About you, typed
 *                               'found'          From Apple Health
 *                               'sports'         What do you do?
 *                               'goal'           goal setup, and a plan if one is built
 *                               'crash-reports'  the question at the end
 *                               'over'           Today. There is no setup any more
 *     found                   on 'found': what healthFound() gave (health-found.test.ts). Else null
 *     sports                  Your order, as the contract's SportList has them
 *     start()                 Continue on Welcome
 *     born(typed)             Continue on When were you born?, with what checkBirthDate() gets (birth-date.test.ts)
 *     connectHealth()         Continue on Apple Health
 *     typeInstead()           Type it in
 *     aboutYou(typed)         Continue on About you, with what readAboutYou() gets (about-you.test.ts)
 *     looksRight(weight?)     Looks right. With the weight, { lb } or { kg }, if the screen asked for one and it was typed
 *     chooseSports(sports)    Continue on What do you do?, also with nothing picked
 *     setupDone()             the last setup screen closed
 *     answerCrashReports(yes) the answer to the question at the end
 *
 *   Each call resolves when the next step is there and what was answered is saved. `step`, `found` and `sports` are read
 *   again after it. A call that does not belong to the step changes nothing.
 *
 * All of this has to load without React Native and without a screen: firstRun.ts may import no .tsx file. It talks to Apple's
 * packages through thin wrappers of its own, x.ios.ts beside x.ts, so nothing here knows their names.
 */
type FirstRun = Awaited<ReturnType<(typeof import('@/state/firstRun'))['openFirstRun']>>;

/** What Apple says about the age. `law`: whether the law applies to this person. */
interface AppleAge {
  readonly law: boolean;
  /** The two ends of the range, 'declined' or 'error'. */
  readonly says: readonly [lower: number | null, upper: number | null] | 'declined' | 'error';
}

/** Every file with a twin for the iPhone. Metro takes that one there; Jest would take the other. */
const SRC = resolve(__dirname, '../../../src');
const TWINS = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).flatMap((file) => {
  const [, name, end] = /^(.*)\.(ios|native)\.tsx?$/.exec(file) ?? [];
  if (!name || !end || !['ts', 'tsx'].some((x) => existsSync(join(SRC, `${name}.${x}`)))) return [];
  return [[join(SRC, name), join(SRC, `${name}.${end}`)] as const];
});

/** Packages the first run has no business with before the age question. Any call to one of them is heard. */
const HEARD = [
  'expo-apple-authentication',
  'expo-audio',
  'expo-background-task',
  'expo-camera',
  'expo-location',
  'expo-notifications',
  'expo-task-manager',
  'react-native-purchases',
];

export class NewPhone {
  /** What the app asked for, in order: Apple's sheets, the network, an id for this phone. */
  readonly heard: string[] = [];
  /** Everything the app wrote to the console. */
  readonly logs: string[] = [];
  /** Kept outside the app: AsyncStorage and the keychain. */
  readonly files = new Map<string, string>();
  readonly secrets = new Map<string, string>();
  readonly database = new PhoneDatabase();
  readonly health = appleHealth();
  /** The date of birth in Apple Health. */
  birthDateInHealth: Date | undefined;
  /** Apple's Health sheet fails to open. */
  healthIsBroken = false;
  apple: AppleAge = { law: false, says: 'error' };

  private held!: LogState;
  private saving: Promise<unknown> = Promise.resolve();
  private reduce!: (typeof import('@/state/logStore'))['logReducer'];
  private persistence!: ReturnType<(typeof import('@/data/logPersistence'))['createLogPersistence']>;
  private now!: FirstRun;

  /** The app starts from cold and reads what the phone kept. */
  async open() {
    await this.saving;
    jest.resetModules();
    for (const [name, stand] of Object.entries(this.packages())) jest.doMock(name, () => stand);
    for (const [name, twin] of TWINS) jest.doMock(name, () => jest.requireActual<object>(twin));
    globalThis.fetch = (async (input: string | URL | Request) => {
      this.heard.push(`network ${input instanceof Request ? input.url : String(input)}`);
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    const { createLogPersistence } = jest.requireActual<typeof import('@/data/logPersistence')>('@/data/logPersistence');
    const { logReducer } = jest.requireActual<typeof import('@/state/logStore')>('@/state/logStore');
    const { openFirstRun } = jest.requireActual<typeof import('@/state/firstRun')>('@/state/firstRun');
    this.reduce = logReducer;
    this.persistence = createLogPersistence();
    this.held = await this.persistence.load();
    this.now = await openFirstRun({ log: () => this.held, dispatch: this.dispatch });
    await this.saving;
    return this;
  }

  /** What is on the screen. */
  get step() {
    return this.now.step;
  }
  get found() {
    return this.now.found;
  }
  get sports() {
    return this.now.sports;
  }
  get log() {
    return this.held;
  }

  /** What the person does on the screen. */
  async does(what: (run: FirstRun) => Promise<unknown>) {
    await what(this.now);
    await this.saving;
    return this;
  }

  /** The current records of a kind in the phone's table (docs/SCHEMA.md, section 5), by id. */
  records(kind: string): Record<string, unknown> {
    const rows = this.database.rows<{ id: string; body: string | null }>(
      'SELECT id, body FROM records WHERE kind = ? AND deleted = 0',
      kind,
    );
    return Object.fromEntries(rows.map(({ id, body }) => [id, body === null ? null : (JSON.parse(body) as unknown)]));
  }

  /** Everything the phone still holds once the app is gone, and everything it wrote to its logs, as one text. */
  everythingKept() {
    const { tables } = this.database.dump();
    return JSON.stringify({ files: [...this.files], secrets: [...this.secrets], tables, logs: this.logs });
  }

  private readonly dispatch = (action: LogAction) => {
    this.held = this.reduce(this.held, action);
    const now = this.held;
    this.saving = this.saving.then(() => this.persistence.save(now));
  };

  /** A package of which every call is heard. It answers nothing. */
  private ear(name: string): object {
    return new Proxy(
      { __esModule: true },
      {
        get: (known, call) => {
          if (typeof call !== 'string' || call in known) return Reflect.get(known, call) as unknown;
          if (call === 'then') return undefined;
          if (call === 'default') return this.ear(name);
          return async () => void this.heard.push(`${name} ${call}`);
        },
      },
    );
  }

  private packages(): Record<string, object> {
    const { files, secrets, heard } = this;
    const both = (module: object) => ({ __esModule: true, default: module, ...module });
    const asyncStorage = {
      getItem: async (key: string) => files.get(key) ?? null,
      setItem: async (key: string, value: string) => void files.set(key, value),
      removeItem: async (key: string) => void files.delete(key),
      getAllKeys: async () => [...files.keys()],
      multiGet: async (names: string[]) => names.map((k) => [k, files.get(k) ?? null] as const),
      multiSet: async (pairs: [string, string][]) => pairs.forEach(([k, v]) => files.set(k, v)),
      multiRemove: async (names: string[]) => names.forEach((k) => files.delete(k)),
      clear: async () => files.clear(),
    };
    const range = async () => {
      heard.push('age range');
      const { says } = this.apple;
      if (typeof says === 'string') throw new Error(says === 'declined' ? 'The person declined' : 'Not available');
      return { lowerBound: says[0], upperBound: says[1], ageRangeDeclaration: 'guardianDeclared' };
    };
    const uuid = () => {
      heard.push('a new id');
      return randomUUID();
    };
    return {
      ...Object.fromEntries(HEARD.map((name) => [name, this.ear(name)])),
      'expo-sqlite': this.database.module,
      '@react-native-async-storage/async-storage': both(asyncStorage),
      'expo-secure-store': both({
        AFTER_FIRST_UNLOCK: 0,
        AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
        WHEN_UNLOCKED: 5,
        WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
        isAvailableAsync: async () => true,
        getItem: (key: string) => secrets.get(key) ?? null,
        setItem: (key: string, value: string) => void secrets.set(key, value),
        getItemAsync: async (key: string) => secrets.get(key) ?? null,
        setItemAsync: async (key: string, value: string) => void secrets.set(key, value),
        deleteItemAsync: async (key: string) => void secrets.delete(key),
      }),
      'expo-crypto': both({ randomUUID: uuid }),
      'expo-constants': both({ expoConfig: { version: '1.0.0' } }),
      'expo-updates': both({
        isEnabled: true,
        checkForUpdateAsync: async () => {
          heard.push('look for an update');
          return { isAvailable: false };
        },
        fetchUpdateAsync: async () => {
          heard.push('fetch an update');
          return { isNew: false };
        },
        reloadAsync: async () => undefined,
      }),
      'expo-observe': this.observe(),
      'expo-age-range': both({
        // As in version 58: false or null when the law does not apply, or when iOS cannot say.
        isEligibleForAgeFeaturesAsync: async () => this.apple.law,
        getRequiredRegulatoryFeaturesAsync: async () => (this.apple.law ? ['declaredAgeRangeRequired'] : []),
        requestAgeRangeAsync: range,
      }),
      'react-native': {
        Platform: { OS: 'ios', Version: '26.0', select: <T>(of: { ios?: T; default?: T }) => of.ios ?? of.default },
        AppState: { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) },
        Linking: { openSettings: async () => undefined, openURL: async () => true },
        NativeModules: {},
      },
      '@kingstinct/react-native-healthkit': this.healthKit(),
    };
  }

  /** Telling it not to collect is fine at any time. Anything else is a report on its way. */
  private observe() {
    const Observe = {
      setConsent: async (consent: string) => {
        if (consent === 'granted') this.heard.push('crash reports on');
      },
      configure: () => undefined,
      dispatchEvents: async () => void this.heard.push('send crash reports'),
      reportError: () => void this.heard.push('a crash report'),
      logEvent: () => void this.heard.push('an event'),
    };
    return { __esModule: true, default: Observe, Observe, AppMetrics: Observe };
  }

  private healthKit() {
    return new Proxy(this.health.library, {
      get: (library, call) => {
        const real = Reflect.get(library, call) as unknown;
        if (call === 'getDateOfBirthAsync') return async () => this.birthDateInHealth;
        if (call === 'getDateOfBirth') return () => this.birthDateInHealth;
        if (call !== 'requestAuthorization') return real;
        return async (asked: unknown) => {
          this.heard.push('Apple Health sheet');
          if (this.healthIsBroken) throw new Error('Health data is unavailable');
          return (real as (asked: unknown) => Promise<boolean>)(asked);
        };
      },
    });
  }
}

/** A phone on which Telic was just installed and opened. */
export const newPhone = () => new NewPhone().open();

/** Somebody made up, born on May 5, 1990. */
export const BORN = { month: '05', day: '05', year: '1990' };
export const ABOUT_YOU = { height: { ft: '5', in: '10' }, weight: { lb: '171.6' }, sex: 'female' } as const;

/** Stands at When were you born? */
export const atTheDate = async () => (await newPhone()).does((run) => run.start());

/** Stands at Apple Health. */
export const atHealth = async () => (await atTheDate()).does((run) => run.born(BORN));

/** Somebody with nothing in Apple Health, who types everything. Stands at What do you do? */
export async function typedAll() {
  const phone = await atHealth();
  await phone.does((run) => run.connectHealth());
  await phone.does((run) => run.typeInstead());
  return phone.does((run) => run.aboutYou(ABOUT_YOU));
}

/** An activity as it is saved. The first one picked is the main thing. */
export const sport = (id: string, name: string) => ({ id, name, aim: null, fixedDays: [] });
