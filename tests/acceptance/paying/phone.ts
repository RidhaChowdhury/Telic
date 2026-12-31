import { Phone } from '../data/app';
import { signIn as signedByApple } from '../data/apple';

import { AppStore, type Offline, type Plan } from './app-store';
import { PayingServer, type PayingPhone } from './server';

/**
 * The app without its screens, on a phone that can buy. Below it stand a pretend App Store and RevenueCat (app-store.ts)
 * and the real server code with a pretend RevenueCat of its own (server.ts). The phone and its small stores are those of
 * ../data/app.ts, so `open` is a real cold start.
 *
 * From the app it uses two files, neither of which loads a screen:
 *
 * src/state/entitlement.ts
 *   entitlementStore.getState()      what the two texts below are made from. Its inside is the app's own, but for `pending`:
 *                                    what somebody was doing when the sheet came up, or null. The coach's text field and the
 *                                    photo screen read it, so it stays when the sheet is closed. It never leaves the phone
 *   checkPlan()                      asks the server for the plan. The app does this when it opens and each time it comes
 *                                    to the front, and it is where it starts to listen to RevenueCat
 *   openYourPlan()                   Settings, Your plan was opened: the same, and the price of what they pay for
 *   PAID_PARTS                       every part of the app that is ever locked. There is no other list
 *   isLocked(part)                   true when a tap on that part brings up the sheet. A free try that is left opens the
 *                                    coach's messages and food photos. The first check-in is free: the check-in asks only after it
 *   openSubscribe(from, pending?)    shows the sheet at once, and resolves when the store has said its prices or did not
 *   loadPrices()                     Try again, on the sheet
 *   choosePlan(plan)                 a tap on a plan. The yearly one is chosen when the sheet opens
 *   buy()                            the button. Resolves once Apple has answered, and our server after it
 *   restore()                        Restore, on the sheet and on Your plan
 *   closeSubscribe()                 Close, Keep using Telic free, a swipe down, and Back to coach
 *   takePending()                    what was waiting, to send it now. Null as long as it is locked, and null the second time
 *   managePlan()                     Manage or cancel: Apple's own page
 *
 * src/ui/subscribe/text.ts
 *   sheetText(state)                 all the sheet says, as SheetText below. Null while it is closed
 *   planText(state)                  all Your plan says, as PlanText below
 */
export type From = 'coach' | 'photo' | 'checkin' | 'settings';
export type PaidPart = 'coach.message' | 'coach.travelling' | 'coach.short_on_time' | 'food.photo' | 'check_in';
export type Pending =
  | { readonly kind: 'message'; readonly text: string }
  | { readonly kind: 'photo'; readonly uri: string }
  | { readonly kind: 'checkin'; readonly week: number };

/** '' and null stand for nothing there. */
export interface SheetText {
  readonly title: string;
  readonly close: string;
  readonly keep: string;
  readonly restore: string;
  /** Their own message, as they typed it. '' for a photo or a check-in. */
  readonly asked: string;
  /** What happens to it, such as "Saved. It sends when Pro is on." */
  readonly kept: string;
  /** What is in Pro, a line for each. */
  readonly included: readonly string[];
  /** What is always free. */
  readonly free: string;
  readonly plans: readonly {
    readonly plan: Plan;
    readonly name: string;
    /** How long it lasts, such as "1 year". */
    readonly length: string;
    /** The whole amount that is billed. A price by the month stands somewhere else, and smaller. */
    readonly price: string;
    readonly chosen: boolean;
  }[];
  /** The line about the locked price. */
  readonly lock: string;
  /** What just happened: the one plain line, or after a purchase all that is said about it. */
  readonly said: string;
  readonly button: { readonly title: string; readonly live: boolean } | null;
  readonly tryAgain: string;
  /** What is charged, how often, and how to stop it. */
  readonly terms: string;
  readonly links: readonly string[];
}
export interface PlanText {
  /** The one line at the top, when something has to be said. */
  readonly said: string;
  readonly rows: readonly string[];
  readonly buttons: readonly string[];
}

interface Telic {
  readonly entitlementStore: { getState(): State };
  checkPlan(): Promise<void>;
  openYourPlan(): Promise<void>;
  readonly PAID_PARTS: readonly PaidPart[];
  isLocked(part: PaidPart): boolean;
  openSubscribe(from: From, pending?: Pending): Promise<void>;
  loadPrices(): Promise<void>;
  choosePlan(plan: Plan): void;
  buy(): Promise<void>;
  restore(): Promise<void>;
  closeSubscribe(): void;
  takePending(): Pending | null;
  managePlan(): Promise<void>;
}
interface State {
  readonly pending: Pending | null;
}
interface Texts {
  sheetText(state: State): SheetText | null;
  planText(state: State): PlanText;
}

const TELIC = 'https://telic.test';
export const APPLE_ID = '000000.test';

export class BuyingPhone extends Phone {
  /** What the app of this phone can do. A cold start brings a new one. */
  telic!: Telic;
  private texts!: Texts;
  private noSignal = false;
  private token = '';
  private lastTurn: Promise<unknown> = Promise.resolve();
  /** How far this phone's clock is ahead of the server's. */
  aheadMs = 0;
  /** Every call that left for our server, also what did not arrive. */
  readonly asked: string[] = [];

  constructor(
    readonly server: PayingServer,
    readonly store: AppStore,
  ) {
    super(server.db);
    // The server's own calls go on to the pretend Apple, RevenueCat and models. Only the app calls this address.
    const outside = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input as RequestInfo, init);
      return new URL(request.url).origin === TELIC ? this.reaches(request) : outside(request);
    };
  }

  /** A cold start, up to the moment Today is there. */
  override async open() {
    await super.open();
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'public-key-for-tests';
    jest.isolateModules(() => {
      jest.doMock('react-native-purchases', () => this.store.package());
      jest.doMock('react-native', () => ({
        Platform: { OS: 'ios', select: (of: { ios?: unknown; default?: unknown }) => of.ios ?? of.default },
        AppState: { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) },
        Linking: { openURL: async () => undefined },
      }));
      jest.doMock('expo-apple-authentication', () => ({}));
      this.telic = jest.requireActual<Telic>('@/state/entitlement');
      this.texts = jest.requireActual<Texts>('@/ui/subscribe/text');
    });
    await this.telic.checkPlan();
    return this;
  }

  private async reaches(request: Request): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    this.asked.push(`${request.method} ${pathname}`);
    if (this.noSignal) throw new TypeError('Network request failed');
    this.token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? this.token;
    const text = await request.text();
    const ask = async () => {
      const body: unknown = text ? JSON.parse(text) : undefined;
      return this.server.call(request.method, pathname + search, body, Object.fromEntries(request.headers));
    };
    underWay += 1;
    try {
      const { status, body } = await (this.aheadMs ? this.onServersTime(ask) : ask());
      return new Response(body === '' ? null : typeof body === 'string' ? body : JSON.stringify(body), { status });
    } finally {
      underWay -= 1;
    }
  }

  /** One call after the other, because there is one clock here, and it is put back for the phone after each. */
  private onServersTime<T>(ask: () => Promise<T>): Promise<T> {
    const turn = this.lastTurn.then(async () => {
      const phonesTime = Date.now();
      jest.setSystemTime(phonesTime - this.aheadMs);
      try {
        return await ask();
      } finally {
        jest.setSystemTime(phonesTime);
      }
    });
    this.lastTurn = turn.catch(() => undefined);
    return turn;
  }

  // ---------- the person ----------

  /** This phone's token and person on the server, for what server.ts asks and does. */
  get person(): PayingPhone {
    const { token } = this;
    if (!token) throw new Error('This phone never called the server');
    return {
      token,
      send: (method, path, body) => this.server.call(method, path, body, { Authorization: `Bearer ${token}` }),
      answer: (kind, granted, at, wording = '2026-12-30') =>
        this.person.send('PUT', '/v1/consents', { consents: [{ kind, granted, at, wording }] }),
    };
  }

  /** Sign in with Apple, with the steps of the app. */
  override async signIn(appleId: string) {
    const { rememberAppleSignIn } = this.account();
    await signedByApple(
      {
        send: async (_, __, body) => {
          const { identityToken } = body as { identityToken: string };
          const { linked } = await rememberAppleSignIn({ appleUserId: appleId, identityToken, name: null });
          return { status: linked ? 200 : 500, body: null };
        },
        answer: () => Promise.reject(new Error('Not needed to sign in')),
      },
      appleId,
    );
  }
  private account() {
    let account!: typeof import('@/data/account');
    jest.isolateModules(() => {
      account = jest.requireActual<typeof import('@/data/account')>('@/data/account');
    });
    return account;
  }

  /** No signal, for our server and for the store. Null brings it back. */
  set signal(on: true | Offline) {
    this.noSignal = on !== true;
    this.store.offline = on === true ? null : on;
  }

  // ---------- what they see ----------

  /** The sheet. Stops the test when it is not there. */
  get sheet(): SheetText {
    const text = this.texts.sheetText(this.telic.entitlementStore.getState());
    if (!text) throw new Error('The sheet is not open');
    return text;
  }
  get sheetIsOpen() {
    return this.texts.sheetText(this.telic.entitlementStore.getState()) !== null;
  }
  get yourPlan(): PlanText {
    return this.texts.planText(this.telic.entitlementStore.getState());
  }
  get pending() {
    return this.telic.entitlementStore.getState().pending;
  }
  /** The parts of the app that a tap does not open now. */
  get locked(): readonly PaidPart[] {
    return this.telic.PAID_PARTS.filter((part) => this.telic.isLocked(part));
  }
}

/** Every text in it, whatever it is called, on one line. */
export const allOf = (text: SheetText | PlanText) => {
  const words = (part: unknown): string[] =>
    typeof part === 'string' ? [part] : part && typeof part === 'object' ? Object.values(part).flatMap(words) : [];
  return words(text).join(' | ');
};

const servers: PayingServer[] = [];
/** After each test, also one that never got as far as a phone. */
export const closeServers = () => servers.splice(0).forEach((server) => server.close());

/** A person, their phone, the store and the server. */
export interface Scene {
  readonly server: PayingServer;
  readonly store: AppStore;
  readonly phone: BuyingPhone;
}

/** Somebody signed in, who said yes to the coach and to food photos and never paid. */
export async function somebody({ tries }: { tries: 'all left' | 'none left' }): Promise<Scene> {
  const server = new PayingServer();
  servers.push(server);
  // As the test server, which has no limits by the minute and does not write that down at each call.
  server.settings = { ...server.settings, ENVIRONMENT: 'staging' };
  const store = new AppStore(server);
  const phone = await new BuyingPhone(server, store).open();
  await phone.signIn(APPLE_ID);
  for (const kind of ['coach', 'food_photo'] as const) await phone.person.answer(kind, true, '2026-12-30T07:00:00.000Z');
  if (tries === 'none left') await server.useEveryTry(phone.person);
  await phone.telic.checkPlan();
  return { server, store, phone };
}

/** The same, after they have bought this plan on the sheet and closed it. */
export async function subscriber(plan: Plan): Promise<Scene> {
  const scene = await somebody({ tries: 'none left' });
  const { telic } = scene.phone;
  await telic.openSubscribe('settings');
  telic.choosePlan(plan);
  await telic.buy();
  telic.closeSubscribe();
  if (scene.phone.locked.length) throw new Error(`Bought ${plan}, and still locked: ${scene.phone.locked.join(', ')}`);
  return scene;
}

/** Calls to our server that are not answered yet, from every phone. */
let underWay = 0;
const oneTurn = () => new Promise<void>((go) => setImmediate(go));
/** The app and the server do what they can do without time passing. */
async function settled() {
  for (let quiet = 0; quiet < 10; quiet = underWay ? 0 : quiet + 1) await oneTurn();
}

/**
 * Lets this many seconds go by for the app, without a wait for the person who runs the tests. For what the app does by
 * itself a little later, such as asking again. A call to the server takes no time.
 */
export async function wait(sec: number) {
  await settled();
  for (let left = sec * 1000; left > 0; left -= 250) {
    await jest.advanceTimersByTimeAsync(Math.min(left, 250));
    await settled();
  }
}
/** From here on time passes only with `wait`. */
export const holdTime = () =>
  jest.useFakeTimers({
    now: Date.now(),
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
