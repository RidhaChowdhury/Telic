import { createHash } from 'node:crypto';

import { ENDPOINTS, type Endpoint } from '@/contracts/api/endpoints';
import { ApiError } from '@/contracts/api/errors';
import { CoachTurn, Me, PhotoRequest, PlanOffer } from '@/contracts/api/payloads';
import { DEFAULT_COACH } from '@/contracts/entities/coach';

import worker from '../../../server/src/index';
import { onlyApple, realNetwork, signIn as signInWithApple } from '../data/apple';
import { emptyD1, type TestD1 } from '../data/d1';
import { stopTheClock, type Answer, type Phone } from '../data/server';

import { message, RevenueCat, REVENUECAT_KEY, type Message, type MessageType, type Purchase } from './revenuecat';

/** The server with a pretend RevenueCat beside it. Names of settings are from docs/ENV_SETUP.md, the values are invented. */
export const HOOK_SECRET = 'webhook-secret-for-tests';
export const LIMITS = {
  tasteMessages: 3,
  tastePhotos: 2,
  messagesADay: 50,
  photosADay: 20,
  lighterAfterMicroUsd: 1_000_000,
  stopADayMicroUsd: 1_000_000,
  foundingEndsAt: '2027-03-01T00:00:00.000Z',
};
const SETTINGS = {
  APPLE_AUDIENCE: 'com.telic.ios',
  COACH_ON: '1',
  COACH_MODEL: 'model-for-tests',
  PHOTO_MODEL: 'model-for-tests',
  ANTHROPIC_API_KEY: 'model-key-for-tests',
  REVENUECAT_SECRET_KEY: REVENUECAT_KEY,
  REVENUECAT_WEBHOOK_SECRET: HOOK_SECRET,
  PLAN_LIMITS: JSON.stringify(LIMITS),
};

export type What = 'coach' | 'photo';
/** `safety`: the answer was the reviewed help for pain, illness or a crisis. `failed` is also a photo with no food in it. */
export type Outcome = 'answered' | 'refused' | 'failed' | 'safety';
/** What the coach and the photo reader call once an answer has ended. `env` is what the server's `fetch` gets. */
interface Entitlement {
  countAnswer(env: unknown, answer: { person: string; what: What; id: string; outcome: Outcome; now: string }): Promise<unknown>;
}
/** Read when it is first needed, so a test that needs no count does not fail for want of it. */
const entitlement = () => jest.requireActual<Entitlement>('../../../server/src/services/entitlement');

const app = worker as unknown as { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };

const NOON = '2026-12-30T12:00:00.000Z';
const BODIES: Record<What, (id: string) => object> = {
  coach: (turnId) =>
    CoachTurn.parse({
      turnId,
      text: 'What should I do today?',
      image: null,
      origin: 'typed',
      about: null,
      now: { at: NOON, day: '2026-12-30', clock: '12:00', zone: 'UTC' },
      profile: 'Adult, 170 cm, 70 kg. Rows and climbs.',
      today: null,
      week: null,
      history: [],
      summary: null,
      memories: [],
      prefs: { ...DEFAULT_COACH, enabled: true },
    }),
  photo: (photoId) =>
    PhotoRequest.parse({ photoId, image: { type: 'image/jpeg', base64: '/9j/4AAQSkZJRg==' }, takenAt: NOON, localHour: 12 }),
};

/** Every address of release 1 that needs a plan, from the contract. A new one is tested without a change here. */
export const PAID_ROUTES = Object.entries<Endpoint>(ENDPOINTS)
  .filter(([, e]) => e.release === 'R1' && e.paid)
  .map(([route, e]) => [route, e.paid as What] as const);
const all = (word: string) => Object.fromEntries(PAID_ROUTES.map(([route]) => [route, word]));
export const OPEN = all('open');
export const CLOSED = all('plan_required');

/**
 * `open` says only that the plan does not stop it: what the coach or the photo reader then answers is another task. 501
 * is what stands there until they are built. 502 and 503 count only when a model was asked, and then it was the model
 * that did not answer. Without one the server turned the person away itself.
 */
function word({ status, body }: Answer, modelWasAsked: boolean): string {
  if ([200, 501].includes(status) || (modelWasAsked && [502, 503].includes(status))) return 'open';
  const no = ApiError.safeParse(body);
  if (!no.success) return `${status} in a shape that is not in the contract`;
  return status === 402 ? no.data.error : `${status} ${no.data.error}`;
}

/** A phone, and the id of its person on the server: the id RevenueCat is given. */
export interface PayingPhone extends Phone {
  readonly token: string;
}

export const clockAt = (iso: string) => jest.setSystemTime(new Date(iso));

export class PayingServer {
  readonly db: TestD1 = emptyD1();
  readonly revenueCat = new RevenueCat();
  /** Every model and every other address the server asked. Left out: Apple's keys for signing in, and RevenueCat. */
  readonly others: string[] = [];
  settings: Record<string, string | undefined> = { ...SETTINGS };
  private made = 0;

  constructor() {
    stopTheClock();
    onlyApple();
    const apple = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input as RequestInfo, init);
      const { hostname } = new URL(request.url);
      if (hostname === 'appleid.apple.com') return apple(request);
      if (hostname === 'api.revenuecat.com') return this.revenueCat.answer(request);
      this.others.push(request.url);
      return Response.json({ error: 'Not in tests' }, { status: 503 });
    };
  }

  close() {
    realNetwork();
    jest.useRealTimers();
  }

  /** The model that Cloudflare runs is no address but a connection. It does not answer either. */
  private readonly cloudflaresModel = {
    run: async (model: string) => {
      this.others.push(model);
      throw new Error('Not in tests');
    },
  };
  private env = () => ({ ...this.settings, DB: this.db.forOneCall(), AI: this.cloudflaresModel });

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const later: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => void later.push(work), passThroughOnException: () => undefined };
    const init = { method, headers: { 'Content-Type': 'application/json', 'X-Telic-App': '1.0.0 (1)', ...headers } };
    const request = new Request(`https://telic.test${path}`, body === undefined ? init : { ...init, body: JSON.stringify(body) });
    const answer = await app.fetch(request, this.env(), ctx);
    const text = await answer.text();
    await Promise.all(later);
    try {
      return { status: answer.status, body: JSON.parse(text) };
    } catch {
      return { status: answer.status, body: text };
    }
  }

  // ---------- phones and people ----------

  /** A fresh install. Its person has no name yet, and has said yes to the coach and to food photos. */
  async phone(): Promise<PayingPhone> {
    const made = await this.call('POST', '/v1/devices', { adult: true });
    if (made.status !== 201) throw new Error(`POST /v1/devices answered ${made.status}, not 201`);
    const { token } = made.body as { token: string };
    const phone: PayingPhone = {
      token,
      send: (method, path, body) => this.call(method, path, body, { Authorization: `Bearer ${token}` }),
      answer: (kind, granted, at, wording = '2026-12-30') =>
        phone.send('PUT', '/v1/consents', { consents: [{ kind, granted, at, wording }] }),
    };
    await phone.answer('coach', true, '2026-12-30T07:00:00.000Z');
    await phone.answer('food_photo', true, '2026-12-30T07:00:00.000Z');
    return phone;
  }

  /** The same, signed in with this made-up Apple ID. */
  async signedInPhone(appleId: string): Promise<PayingPhone> {
    const phone = await this.phone();
    await this.signIn(phone, appleId);
    return phone;
  }

  signIn = (phone: PayingPhone, appleId: string) => signInWithApple(phone, appleId);

  person(phone: PayingPhone): string {
    const hash = createHash('sha256').update(phone.token).digest('hex');
    return String(this.db.rows('SELECT person_id FROM devices WHERE token_hash = ?', hash)[0]?.person_id);
  }

  // ---------- free tries ----------

  /** An answer has ended. Without an id it is a new message or photo. */
  async answered(phone: PayingPhone, what: What, outcome: Outcome = 'answered', id = `${what}-${(this.made += 1)}`) {
    await entitlement().countAnswer(this.env(), { person: this.person(phone), what, id, outcome, now: new Date().toISOString() });
  }

  async offer(phone: PayingPhone) {
    const answer = await phone.send('GET', '/v1/plan');
    if (answer.status !== 200) throw new Error(`GET /v1/plan answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    return PlanOffer.parse(answer.body);
  }

  async triesLeft(phone: PayingPhone) {
    const { messagesLeft, photosLeft } = await this.offer(phone);
    return { messagesLeft, photosLeft };
  }

  async useEveryTry(phone: PayingPhone) {
    for (let n = 0; n < LIMITS.tasteMessages; n += 1) await this.answered(phone, 'coach');
    for (let n = 0; n < LIMITS.tastePhotos; n += 1) await this.answered(phone, 'photo');
  }

  // ---------- the plan ----------

  /** RevenueCat tells the server something, with the secret both sides hold. */
  tell(told: Message | object, authorization = `Bearer ${HOOK_SECRET}`) {
    return this.call('POST', '/v1/webhooks/revenuecat', told, { Authorization: authorization });
  }

  /** RevenueCat knows something new about a person, and tells the server. */
  changes(phone: PayingPhone, type: MessageType, bought: Purchase, more?: Record<string, unknown>): Promise<Message> {
    return this.changesUnder(this.person(phone), type, bought, more);
  }

  /** The same, for the person id a purchase was made under. That is an older one when somebody signed in after buying. */
  async changesUnder(person: string, type: MessageType, bought: Purchase, more?: Record<string, unknown>): Promise<Message> {
    this.revenueCat.knows(person, bought);
    const told = message(type, person, bought, more);
    const answer = await this.tell(told);
    if (answer.status !== 200)
      throw new Error(`The message ${type} was answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    return told;
  }

  /** Somebody buys. Stops the test when the server does not say Pro after it. */
  async buys(phone: PayingPhone, bought: Purchase) {
    await this.changes(phone, 'INITIAL_PURCHASE', bought);
    const { plan } = await this.me(phone);
    if (plan !== 'pro') throw new Error(`Bought, and GET /v1/me still says ${plan}`);
  }

  /** Signed in, no free try left, and with a plan. */
  async subscriber(appleId: string, bought: Purchase): Promise<PayingPhone> {
    const phone = await this.signedInPhone(appleId);
    await this.useEveryTry(phone);
    await this.buys(phone, bought);
    return phone;
  }

  async me(phone: PayingPhone) {
    const answer = await phone.send('GET', '/v1/me');
    if (answer.status !== 200) throw new Error(`GET /v1/me answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    return Me.parse(answer.body);
  }

  /** Sends one new message, or one new photo, and says what came of it. */
  private async tries(phone: PayingPhone, route: string, what: What) {
    const [method = '', path = ''] = route.split(' ');
    const askedBefore = this.others.length;
    const answer = await phone.send(method, path, this.body(what));
    return word(answer, this.others.length > askedBefore);
  }
  isOpen(phone: PayingPhone, what: What) {
    return this.tries(phone, PAID_ROUTES.find(([, paid]) => paid === what)?.[0] ?? '', what);
  }

  /** What each paid address says to this phone: compare with OPEN or CLOSED. */
  async paidParts(phone: PayingPhone) {
    const said: Record<string, string> = {};
    for (const [route, what] of PAID_ROUTES) said[route] = await this.tries(phone, route, what);
    return said;
  }

  /** The well formed body of a paid address, for a test that adds something to it. */
  body = (what: What) => BODIES[what](`${what}-${(this.made += 1)}`);
}
