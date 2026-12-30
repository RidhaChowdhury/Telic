import type { LogAction, LogState } from '@/state/logStore';

import config from '../../../app.config';
import { PhoneDatabase } from '../data/expo-sqlite';

/**
 * An iPhone on which the app can crash and be opened again, with an ear on everything that leaves it about errors.
 *
 * From the app it uses four functions. The first two are named here, because no contract names them:
 *   setErrorReports(agreed)     src/state/errors.ts     Called each time the app opens, with the stored answer to
 *                                                       `privacy.crash`, and again each time that answer changes.
 *   lookForUpdate(firstRunOver) src/native/updates.ts   Called once each time the app opens, with what was stored then.
 *   createLogPersistence and logReducer, which keep the log today.
 * All of them have to load without React Native and without a screen: errors.ts and updates.ts may import no .tsx file.
 *
 * What stands in for the iPhone behaves as read on December 30, 2026 in expo-observe 58.1.2, expo-app-metrics,
 * expo-updates 58.0.25 and React Native 0.88.2:
 * - Whether expo-observe may collect is kept on the phone. Until the app says something, app.config.ts decides.
 *   Nothing is collected without a yes, and taking it back deletes what waits.
 * - From the moment expo-observe is imported it writes down every error nobody caught, with its message and stack.
 * - A crash is sent when the app opens again. So is Apple's own report of it ("native.exception"), which holds the text
 *   that React Native's own handler was given.
 * - expo-updates keeps that same text and puts it in its next request, unless app.config.ts puts a word in its place.
 */
type Consent = 'granted' | 'not-granted';
type Handler = (error: unknown, isFatal?: boolean) => void;
interface Report {
  readonly name: string;
  readonly holds: unknown;
}
interface ObserveSettings {
  errorHandlingEnabled?: boolean;
  dispatchingEnabled?: boolean;
  ignoredEvents?: readonly string[];
  networkTraces?: boolean | { enabled?: boolean };
}

const observePlugin = (config.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-observe');
/** Without the line in app.config.ts, expo-observe counts everybody as having agreed. */
const consentAtInstall = (observePlugin?.[1] as { consent?: Consent } | undefined)?.consent ?? 'granted';

const whatItSays = (error: unknown) =>
  error instanceof Error
    ? { type: error.name, message: error.message, stacktrace: error.stack }
    : { message: String(error), stacktrace: undefined };

export class Phone {
  /** Every report that left, as one text each. */
  readonly reports: string[] = [];
  /** Every request for an update that left, as one text each: address and headers. */
  readonly updateRequests: string[] = [];
  /** How many updates were downloaded. */
  downloads = 0;
  offline = false;
  /** An update waits on the server. */
  updateWaits = false;
  /** False from the crash until the app is opened again. */
  running = false;

  private readonly database = new PhoneDatabase();
  private readonly files = new Map<string, string>();
  private consent: Consent = consentAtInstall;
  private settings: ObserveSettings = {};
  private waiting: Report[] = [];
  private textOfLastCrash: string | null = null;
  private onError: Handler = () => undefined;
  private app!: {
    readonly errors: typeof import('@/state/errors');
    readonly updates: typeof import('@/native/updates');
    readonly persistence: ReturnType<(typeof import('@/data/logPersistence'))['createLogPersistence']>;
    readonly logReducer: (typeof import('@/state/logStore'))['logReducer'];
  };
  private held!: LogState;

  // ---------- what the person and the app do ----------
  /** The app's code is loaded and has not read anything yet. */
  async startsToOpen() {
    this.startIphonesPart();
    jest.isolateModules(() => {
      for (const [name, stand] of Object.entries(this.under)) jest.doMock(name, stand);
      // Metro takes x.ios.ts and client.native.ts on an iPhone. Jest would take the twins, which do nothing.
      jest.doMock('@/data/db/client', () => jest.requireActual<object>('@/data/db/client.native'));
      jest.doMock('@/native/errors', () => jest.requireActual<object>('@/native/errors.ios'));
      jest.doMock('@/native/updates', () => jest.requireActual<object>('@/native/updates.ios'));
      const errors = jest.requireActual<typeof import('@/state/errors')>('@/state/errors');
      const updates = jest.requireMock<typeof import('@/native/updates')>('@/native/updates');
      const { createLogPersistence } = jest.requireActual<typeof import('@/data/logPersistence')>('@/data/logPersistence');
      const { logReducer } = jest.requireActual<typeof import('@/state/logStore')>('@/state/logStore');
      this.app = { errors, updates, persistence: createLogPersistence(), logReducer };
    });
  }

  /** Opens the app from cold. `agreed` is the stored answer about crash reports. */
  async open(agreed: boolean, { firstRunOver = true } = {}) {
    await this.startsToOpen();
    this.held = await this.app.persistence.load();
    await this.app.errors.setErrorReports(agreed);
    await this.app.updates.lookForUpdate(firstRunOver);
    this.send();
  }

  /** The switch in Privacy and data, or the question at the end of the first run. */
  async answers(agreed: boolean) {
    await this.app.errors.setErrorReports(agreed);
  }

  get log() {
    return this.held;
  }

  async logs(action: LogAction) {
    this.held = this.app.logReducer(this.held, action);
    await this.app.persistence.save(this.held);
  }

  /** An error nobody caught, which ends the app. */
  crash(error: unknown) {
    this.onError(error, true);
  }

  /** An error nobody caught, after which the app goes on. */
  goesWrong(error: unknown) {
    this.onError(error, false);
    this.send();
  }

  /** The app asks a server for something. expo-observe writes the whole address down if it was told to. */
  asks(url: string) {
    const { networkTraces } = this.settings;
    if (typeof networkTraces === 'object' ? networkTraces.enabled !== false : networkTraces) this.keep('GET', url);
    this.send();
  }

  // ---------- what the iPhone and the packages do ----------
  private startIphonesPart() {
    this.running = true;
    this.send();
    const auto = config.updates?.checkAutomatically;
    if (auto !== 'NEVER' && (auto !== 'ON_ERROR_RECOVERY' || this.textOfLastCrash !== null)) this.askForUpdate();
    this.onError = (error, isFatal) => {
      if (!isFatal || !this.running) return;
      this.textOfLastCrash = Object.values(whatItSays(error)).join('\n');
      this.keep('native.exception', this.textOfLastCrash);
      this.running = false;
    };
    const ErrorUtils = {
      getGlobalHandler: () => this.onError,
      setGlobalHandler: (handler: Handler) => {
        this.onError = handler;
      },
    };
    Object.assign(globalThis, { ErrorUtils, __DEV__: false });
  }

  private keep(name: string, holds: unknown) {
    if (this.running && this.consent === 'granted') this.waiting.push({ name, holds });
  }

  private send() {
    if (this.offline || this.consent !== 'granted') return;
    const { dispatchingEnabled = true, ignoredEvents = [] } = this.settings;
    const leaving = dispatchingEnabled ? this.waiting.filter((r) => !ignoredEvents.includes(r.name)) : [];
    this.waiting = [];
    this.reports.push(...leaving.map((r) => JSON.stringify(r)));
  }

  private askForUpdate() {
    const crash = this.textOfLastCrash === null ? {} : { 'Expo-Fatal-Error': this.textOfLastCrash.slice(0, 1024) };
    this.textOfLastCrash = null;
    if (this.offline) throw new Error('The network connection was lost.');
    const headers = { 'Expo-Platform': 'ios', ...crash, ...config.updates?.requestHeaders };
    this.updateRequests.push(JSON.stringify({ url: config.updates?.url, headers }));
  }

  private readonly observe = () => {
    let writesErrorsDown = true;
    let always: unknown;
    const report = (error: unknown, more?: unknown) => this.keep('js.exception', { ...whatItSays(error), always, more });
    const before = this.onError;
    this.onError = (error, isFatal) => {
      if (writesErrorsDown) report(error);
      before(error, isFatal);
    };
    const Observe = {
      clientId: 'phone-1',
      setConsent: async (consent: Consent) => {
        this.consent = consent;
        if (consent !== 'granted') this.waiting = [];
      },
      configure: (settings: ObserveSettings) => {
        writesErrorsDown = settings.errorHandlingEnabled ?? true;
        this.settings = settings;
      },
      dispatchEvents: async () => this.send(),
      reportError: report,
      logEvent: (name: string, options?: unknown) => this.keep(name, { options, always }),
      reportFeedback: (feedback: unknown) => this.keep('expo.feedback', { feedback, always }),
      markFirstRender: () => this.keep('expo.app_startup.ttr', null),
      markInteractive: (more?: unknown) => this.keep('expo.app_startup.tti', { more, always }),
      setGlobalAttributes: (attributes?: unknown) => {
        always = attributes;
      },
    };
    return { __esModule: true, default: Observe, Observe, AppMetrics: Observe };
  };

  private readonly updates = () => ({
    __esModule: true,
    isEnabled: true,
    checkForUpdateAsync: async () => {
      this.askForUpdate();
      return { isAvailable: this.updateWaits, manifest: undefined, isRollBackToEmbedded: false };
    },
    fetchUpdateAsync: async () => {
      this.askForUpdate();
      this.downloads += 1;
      return { isNew: this.updateWaits, manifest: undefined, isRollBackToEmbedded: false };
    },
    reloadAsync: async () => undefined,
  });

  /** The packages under the app. Each is made when the app imports it, and again each time the app opens. */
  private readonly under: Record<string, () => object> = {
    'expo-observe': this.observe,
    'expo-updates': this.updates,
    'expo-sqlite': () => this.database.module,
    'expo-constants': () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }),
    '@react-native-async-storage/async-storage': () => {
      const storage = {
        getItem: async (key: string) => this.files.get(key) ?? null,
        setItem: async (key: string, value: string) => void this.files.set(key, value),
        removeItem: async (key: string) => void this.files.delete(key),
      };
      return { __esModule: true, default: storage, ...storage };
    },
  };
}
