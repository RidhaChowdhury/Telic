import { webcrypto } from 'node:crypto';

import { PullResponse } from '@/contracts/api/payloads';
import type { ConsentKind } from '@/contracts/consent';
import type { Change } from '@/contracts/sync';
import type { LiftSet, WorkoutSession } from '@/domain/log';
import type { LogAction, LogState } from '@/state/logStore';

import worker from '../../../server/src/index';

import type { TestD1 } from './d1';
import { PhoneDatabase } from './expo-sqlite';

/**
 * The app without its screens, on a phone with a database of its own, talking to the real server code. What stands in
 * for the iPhone is only what lies under the app: expo-sqlite, its small stores, the network and Apple's keys. Each
 * phone loads the app's modules anew, so two phones share nothing, and `reopen` is a real cold start.
 *
 * From the app it uses: createLogPersistence (load, save), logReducer, runSync and runRestore, and the functions of
 * src/data/api, handed over whole. src/state/__tests__/twoPhones.test.ts holds the same names.
 */
const SERVER = 'https://telic.test';
// Every phone loads the whole app, and some hold a thousand records.
jest.setTimeout(30_000);
const server = worker as unknown as { fetch(request: Request, env: unknown): Promise<Response> };

export const BACKUP: readonly ConsentKind[] = ['training', 'food', 'recovery', 'body'];

// ---------- Apple ----------
const encoded = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const keys = webcrypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);
const applesKeys = async () =>
  Response.json({ keys: [{ ...(await webcrypto.subtle.exportKey('jwk', (await keys).publicKey)), kid: 'test' }] });
async function applesWord(sub: string) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://appleid.apple.com', aud: 'com.telic.ios', sub, iat: now, exp: now + 600 };
  const said = `${encoded({ alg: 'RS256', kid: 'test' })}.${encoded(claims)}`;
  const signature = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', (await keys).privateKey, new TextEncoder().encode(said));
  return `${said}.${Buffer.from(signature).toString('base64url')}`;
}

// ---------- the network ----------
interface Call {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}
type Refusal = 'no_consent' | 'unsafe' | 'bad_body';

export class Network {
  offline = false;
  private token = '';
  /** Every call that reached the server. */
  readonly calls: Call[] = [];
  /** Ids the server will not take, and why. */
  readonly refuses = new Map<string, Refusal>();
  /** Asked after the server did its part. True loses the answer on the way back. */
  losesAnswer: (call: Call) => boolean = () => false;
  /** Runs while a call is on its way. */
  meanwhile: (call: Call) => void = () => undefined;

  constructor(private readonly db: TestD1) {}

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const { origin, hostname, pathname, search } = new URL(request.url);
    if (hostname === 'appleid.apple.com') return applesKeys();
    if (origin !== SERVER) throw new Error(`No network in tests: ${request.url}`);
    if (this.offline) throw new TypeError('Network request failed');
    const text = await request.text();
    const call = { method: request.method, path: pathname + search, body: text ? (JSON.parse(text) as unknown) : undefined };
    this.calls.push(call);
    this.token = request.headers.get('Authorization') ?? this.token;
    this.meanwhile(call);
    const answer = await this.answer(call, request.headers);
    if (this.losesAnswer(call)) throw new TypeError('Network request failed');
    return answer;
  };

  /** A call from this phone, past its app: the answer of the server. Throws if anything was refused. Needs a sign-in first. */
  async ask(method: string, path: string, body?: unknown): Promise<unknown> {
    const headers = new Headers({ 'Content-Type': 'application/json', 'X-Telic-App': '1.0.0 (1)', Authorization: this.token });
    const answer = await this.answer({ method, path, body }, headers);
    const said = (await answer.json()) as { invalid?: unknown[] };
    if (!answer.ok || said.invalid?.length)
      throw new Error(`${method} ${path} was refused: ${JSON.stringify(said).slice(0, 300)}`);
    return said;
  }

  /** Changes from this phone, past its app. */
  push(...changes: Change[]) {
    return this.ask('POST', '/v1/entries', { changes });
  }

  /** Everything sent as a changed record, in order. */
  sent() {
    return this.calls
      .filter((c) => c.method === 'POST' && c.path === '/v1/entries')
      .flatMap((c) => (c.body as { changes: Change[] }).changes);
  }

  private async answer({ method, path, body }: Call, headers: Headers): Promise<Response> {
    const ask = (b: unknown) =>
      server.fetch(new Request(SERVER + path, { method, headers, ...(b === undefined ? {} : { body: JSON.stringify(b) }) }), {
        DB: this.db,
      });
    const changes = method === 'POST' && path === '/v1/entries' ? (body as { changes: Change[] }).changes : [];
    const refused = changes.filter((c) => this.refuses.has(c.id));
    if (refused.length === 0) return ask(body);
    const answer = await ask({ changes: changes.filter((c) => !refused.includes(c)) });
    if (!answer.ok) return answer;
    const said = (await answer.json()) as { invalid?: unknown[] };
    const invalid = refused.map(({ id }) => ({ id, reason: this.refuses.get(id), field: null }));
    return Response.json({ ...said, invalid: [...(said.invalid ?? []), ...invalid] });
  }
}

// ---------- the phone ----------
/** The two small stores of an iPhone app, AsyncStorage and the keychain. They outlive the app, not the phone. */
function smallStores() {
  const files = new Map<string, string>();
  const secrets = new Map<string, string>();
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
  const secureStore = {
    __esModule: true as const,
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
  };
  return { asyncStorage: { __esModule: true as const, default: asyncStorage, ...asyncStorage }, secureStore };
}

type Api = typeof import('@/data/api');
interface Sync {
  readonly runSync: (get: () => LogState, dispatch: (a: LogAction) => void, api: Api) => Promise<void>;
  /** What the app does between signing in and storing a yes: it brings back what the server keeps. */
  readonly runRestore?: (pull: Api['pullEntries'], dispatch: (a: LogAction) => void) => Promise<string>;
}
interface App extends Sync {
  readonly api: Api;
  readonly createLogPersistence: (typeof import('@/data/logPersistence'))['createLogPersistence'];
  readonly logReducer: (typeof import('@/state/logStore'))['logReducer'];
}

/** A row of the phone's `records` table (docs/SCHEMA.md, section 5), with its JSON read. */
export interface PhoneRecord {
  readonly kind: string;
  readonly id: string;
  readonly day: string | null;
  readonly at: string | null;
  readonly parent: string | null;
  readonly body: unknown;
  readonly version: number;
  readonly edited_at: string;
  readonly deleted: number;
  readonly dirty: number;
  readonly refused: string | null;
}

/**
 * The phone that is in somebody's hand. The app may load a part of itself late, when no phone is being opened, so what
 * stands in for the iPhone always asks which phone this is.
 */
let inHand: Phone | null = null;
type Under = 'expo-sqlite' | 'expo-secure-store' | '@react-native-async-storage/async-storage' | '@/data/db/client';
const ofThisPhone = (part: Under) => new Proxy({}, { get: (_, name) => Reflect.get(inHand?.under[part] ?? {}, name) as unknown });

export class Phone {
  readonly under: Record<Under, object>;
  readonly network: Network;
  readonly database = new PhoneDatabase();
  private app!: App;
  private persistence!: ReturnType<App['createLogPersistence']>;
  private held!: LogState;
  private saving: Promise<unknown> = Promise.resolve();

  constructor(db: TestD1) {
    this.network = new Network(db);
    const { asyncStorage, secureStore } = smallStores();
    this.under = {
      'expo-sqlite': this.database.module,
      'expo-secure-store': secureStore,
      '@react-native-async-storage/async-storage': asyncStorage,
      '@/data/db/client': {},
    };
  }

  /** A cold start: the app is loaded anew and reads what the phone kept. */
  async open() {
    inHand = this;
    this.saving = Promise.resolve();
    process.env.EXPO_PUBLIC_API_URL = SERVER;
    jest.isolateModules(() => {
      for (const part of ['expo-sqlite', 'expo-secure-store', '@react-native-async-storage/async-storage'] as const)
        jest.doMock(part, () => ofThisPhone(part));
      jest.doMock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
      // Metro takes client.native.ts on an iPhone. Jest would take client.ts, which is for the browser.
      this.under['@/data/db/client'] = jest.requireActual<object>('@/data/db/client.native');
      jest.doMock('@/data/db/client', () => ofThisPhone('@/data/db/client'));
      const { createLogPersistence } = jest.requireActual<typeof import('@/data/logPersistence')>('@/data/logPersistence');
      const { logReducer } = jest.requireActual<typeof import('@/state/logStore')>('@/state/logStore');
      const { runSync, runRestore } = jest.requireActual<Sync>('@/state/syncRun');
      const api = jest.requireActual<Api>('@/data/api');
      this.app = { api, createLogPersistence, logReducer, runSync, runRestore };
    });
    this.persistence = this.app.createLogPersistence();
    this.held = await this.persistence.load();
    return this;
  }

  /** What the screens are given. */
  get log(): LogState {
    return this.held;
  }

  private readonly dispatch = (action: LogAction) => {
    inHand = this;
    this.held = this.app.logReducer(this.held, action);
    const now = this.held;
    this.saving = this.saving.then(() => this.persistence.save(now));
  };

  /** Everything the server holds for this phone's person, page by page, as a new phone would read it. */
  async backup() {
    const bodies: Record<string, unknown> = {};
    const versions: Record<string, number | undefined> = {};
    const deleted: string[] = [];
    for (let since: string | undefined = '0'; since !== undefined;) {
      const page: ReturnType<typeof PullResponse.parse> = PullResponse.parse(
        await this.network.ask('GET', `/v1/entries?since=${since}&limit=500`),
      );
      for (const e of page.entries) [bodies[e.id], versions[e.id]] = [e.body, e.version];
      deleted.push(...(page.deleted ?? []));
      since = page.more ? page.cursor : undefined;
    }
    return { bodies, versions, deleted };
  }

  /** What a person does, saved as the app saves it. */
  async does(...actions: LogAction[]) {
    actions.forEach(this.dispatch);
    await this.saving;
  }

  /** Without waiting for it to be saved, for something that happens in the middle of something else. */
  doesAtOnce(action: LogAction) {
    this.dispatch(action);
  }

  private async online<T>(work: () => Promise<T>): Promise<T> {
    inHand = this;
    const before = globalThis.fetch;
    globalThis.fetch = this.network.fetch as typeof fetch;
    try {
      return await work();
    } finally {
      await this.saving;
      globalThis.fetch = before;
    }
  }

  sync() {
    return this.online(() => this.app.runSync(() => this.held, this.dispatch, this.app.api));
  }

  async signIn(appleId: string) {
    const word = await applesWord(appleId);
    if (!(await this.online(() => this.app.api.linkAppleAccount(word, null)))) throw new Error('Signing in did not work');
  }

  answer(granted: boolean, kinds: readonly ConsentKind[] = BACKUP) {
    return this.does({ type: 'consent', kinds, granted, at: new Date().toISOString(), wording: '2026-12-30' });
  }

  /** A yes to backup with the steps of the app, in its order: signed in, then what the server keeps comes back, then the yes. */
  async agrees(appleId: string, kinds: readonly ConsentKind[] = BACKUP) {
    await this.signIn(appleId);
    const { runRestore, api } = this.app;
    if (runRestore && (await this.online(() => runRestore(api.pullEntries, this.dispatch))) === 'failed')
      throw new Error('What the server keeps did not come back');
    await this.answer(true, kinds);
  }

  /** An older build registered this phone without asking, and kept the token in AsyncStorage. */
  async wasRegistered() {
    const { token } = (await this.network.ask('POST', '/v1/devices', { adult: true })) as { token: string };
    const { setItem } = this.under['@react-native-async-storage/async-storage'] as {
      setItem(key: string, value: string): Promise<void>;
    };
    await setItem('telic.device-token.v1', token);
  }

  /** The phone's own table, in one order. */
  records(kind?: string): PhoneRecord[] {
    return this.database
      .rows<{ kind: string }>('SELECT * FROM records ORDER BY kind, id')
      .filter((r) => kind === undefined || r.kind === kind)
      .map((r) => {
        const row = r as unknown as PhoneRecord & { body: string | null };
        return { ...row, body: row.body === null ? null : (JSON.parse(row.body) as unknown) };
      });
  }

  /** Ids of what still has to reach the server. */
  waiting() {
    return this.records()
      .filter((r) => r.dirty === 1)
      .map((r) => `${r.kind}:${r.id}`);
  }

  /** Changes a setting in the phone's database while the app is closed. No screen for settings exists yet. Null puts it back to its default. */
  async sets(key: string, value: string | number | boolean | null) {
    const now = new Date().toISOString();
    const body = value === null ? null : JSON.stringify({ value });
    this.database.rows(
      `INSERT INTO records (kind, id, body, edited_at, deleted, dirty) VALUES ('setting', ?, ?, ?, ?, 1)
       ON CONFLICT (kind, id) DO UPDATE SET body = excluded.body, edited_at = excluded.edited_at, deleted = excluded.deleted, dirty = 1, refused = NULL
       RETURNING id`,
      key,
      body,
      now,
      value === null ? 1 : 0,
    );
    await this.open();
  }
}

/** A phone that has just installed this build. */
export const newPhone = (db: TestD1) => new Phone(db).open();

/** Sets the clock of every phone and of the server. */
export const setClock = (iso: string) => jest.setSystemTime(new Date(iso));

/** A phone of this person, signed in, that agreed to back up before anything was logged on it. */
export async function phoneWithBackup(db: TestD1) {
  const phone = await newPhone(db);
  await phone.agrees('000000.test');
  await settle(phone);
  return phone;
}

export async function twoPhones(db: TestD1) {
  const [first, second] = [await phoneWithBackup(db), await phoneWithBackup(db)];
  await settle(first, second);
  return { first, second };
}

/** Each phone sends and reads until neither has anything new for the other. */
export async function settle(...phones: Phone[]) {
  for (const phone of [...phones, ...phones]) await phone.sync();
}

/** What a phone's records say, without its own notes on them. Two phones that have heard everything hold the same. */
export const heldBy = (phone: Phone) =>
  phone.records().map(({ kind, id, day, at, parent, body, version, deleted, dirty }) => {
    return { kind, id, day, at, parent, body, version, deleted, dirty };
  });

// ---------- what people log ----------
export const drink = (id: string, at: string, ml = 250): LogAction => ({
  type: 'water/add',
  entry: { id, day: at.slice(0, 10), at, ml, vessel: null },
});

export const meal = (id: string, at: string, kcal = 300): LogAction => ({
  type: 'food/add',
  entry: {
    id,
    day: at.slice(0, 10),
    at,
    meal: 'lunch',
    item: {
      key: `quick:${id}`,
      name: `Food ${id}`,
      brand: null,
      servingLabel: '1 serving',
      perServing: { kcal, proteinG: 10, carbsG: null, fatG: null },
      barcode: null,
    },
    quantity: 1,
    source: 'quick',
  },
});

/** A finished workout, as the app makes it today: its sets have no ids. `lifts` says what was lifted, in kg. */
export const workout = (id: string, startedAt: string, lifts: Readonly<Record<string, readonly number[]>>): WorkoutSession => ({
  id,
  kind: 'lift',
  title: 'Lifting',
  day: startedAt.slice(0, 10),
  startedAt,
  endedAt: new Date(Date.parse(startedAt) + 3_600_000).toISOString(),
  exercises: Object.entries(lifts).map(([name, weights]) => ({
    name,
    sets: weights.map((weightKg) => ({ weightKg, reps: 5, done: true })),
  })),
  run: null,
  mobility: null,
  notes: '',
});

/** The same workout with the sets of one lift changed. */
export function withSets(
  log: LogState,
  session: string,
  lift: string,
  change: (sets: readonly LiftSet[]) => readonly LiftSet[],
): LogAction {
  const before = log.sessions.find((s) => s.id === session);
  if (!before) throw new Error(`This phone does not have the workout ${session}`);
  const exercises = before.exercises.map((e) => (e.name === lift ? { ...e, sets: change(e.sets) } : e));
  return { type: 'session/put', session: { ...before, exercises } };
}

/** Changes the weight of one set. The first set is 0. */
export const lifted = (log: LogState, session: string, lift: string, set: number, weightKg: number) =>
  withSets(log, session, lift, (sets) => sets.map((s, i) => (i === set ? { ...s, weightKg } : s)));

/** Takes one set away. */
export const withoutSet = (log: LogState, session: string, lift: string, set: number) =>
  withSets(log, session, lift, (sets) => sets.filter((_, i) => i !== set));

/** Does one more set after the last one. Like every set a screen makes today, it comes without an id. */
export const withNewSet = (log: LogState, session: string, lift: string, weightKg: number) =>
  withSets(log, session, lift, (sets) => [...sets, { weightKg, reps: 5, done: true }]);

/** The weights of one lift, in order, as the phone shows them. */
export const weights = (log: LogState, session: string, lift: string) =>
  log.sessions
    .find((s) => s.id === session)
    ?.exercises.find((e) => e.name === lift)
    ?.sets.map((s) => s.weightKg);

/** What a phone shows of one workout: each lift with its sets in order, without the ids the app gives them. */
export const setsOf = (log: LogState, session: string) =>
  log.sessions
    .find((s) => s.id === session)
    ?.exercises.map((e) => ({ name: e.name, sets: e.sets.map((s) => [s.weightKg, s.reps, s.done]) }));
