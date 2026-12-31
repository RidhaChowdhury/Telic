import { createHash } from 'node:crypto';

import type { z } from 'zod';

import { ApiError } from '@/contracts/api/errors';
import { Me, PhotoEvent, PhotoRequest } from '@/contracts/api/payloads';
import type { ConsentKind } from '@/contracts/consent';

import worker from '../../../server/src/index';
import { onlyApple, realNetwork, signIn } from '../data/apple';
import { emptyD1, type TestD1 } from '../data/d1';
import { stopTheClock, type Phone } from '../data/server';
import { RevenueCat, REVENUECAT_KEY, type Purchase } from '../paying/revenuecat';

import { base64, jpeg } from './photo-files';
import { MODEL_KEY, PretendReader, PretendSorter, READER } from './photo-models';

/**
 * Our own server with a pretended reader, sorter, Apple and RevenueCat beside it, called the way a phone calls it.
 * Settings have the names of docs/ENV_SETUP.md and invented values. `AI_PRICES` is the one that the tests of S6-03 use.
 */
export const LIMITS = {
  tasteMessages: 50,
  tastePhotos: 500,
  messagesADay: 50,
  photosADay: 500,
  lighterAfterMicroUsd: 1_000_000_000,
  stopADayMicroUsd: 1_000_000_000,
  foundingEndsAt: null as string | null,
};
const SETTINGS: Readonly<Record<string, string>> = {
  APPLE_AUDIENCE: 'com.telic.ios',
  // The test server has no limits by the minute, and does not write that down at each call.
  ENVIRONMENT: 'staging',
  COACH_ON: '1',
  COACH_MODEL: READER,
  COACH_MODEL_LIGHT: READER,
  PHOTO_MODEL: READER,
  ANTHROPIC_API_KEY: MODEL_KEY,
  REVENUECAT_SECRET_KEY: REVENUECAT_KEY,
  REVENUECAT_WEBHOOK_SECRET: 'webhook-secret-for-tests',
  AI_PRICES: JSON.stringify({ [READER]: { input: 1, output: 1 } }),
};
const YES_AT = '2026-12-30T07:00:00.000Z';
export const MONTHLY: Purchase = { product: 'pro_monthly', until: '2027-01-30T17:55:00.000Z' };
/** A sum of money, or the wish for one. */
export const PRICE = /[$€£]|\bpric|\bcosts?\b|\bdiscount/i;

const app = worker as unknown as { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };

export type Photo = z.input<typeof PhotoRequest>;
type Event = z.infer<typeof PhotoEvent>;
type Of<T extends Event['type']> = Extract<Event, { type: T }>;
export type Found = Of<'item'>['food'];

/** The calories of one food at the amount that was guessed, and what they could be. */
export function kcalOf({ item, servings, grams, gramsLow, gramsHigh }: Found) {
  const kcal = item.perServing.kcal * servings;
  if (grams === null || gramsLow === null || gramsHigh === null) throw new Error(`${item.name} came without an amount in grams`);
  return { kcal, low: (kcal * gramsLow) / grams, high: (kcal * gramsHigh) / grams };
}

/**
 * What a phone gets of this answer, for as long as it holds the line. When `phone` is aborted the phone gets nothing more, and
 * the server is told, as Cloudflare tells it: its stream is cancelled.
 */
export async function heardBy(phone: AbortSignal, answering: Promise<Response>): Promise<Response> {
  const gone = new Promise<never>((_, reject) => {
    if (phone.aborted) reject(phone.reason as Error);
    phone.addEventListener('abort', () => reject(phone.reason as Error));
  });
  void answering.then((late) => (phone.aborted ? late.body?.cancel(phone.reason) : undefined)).catch(() => undefined);
  const { body, status, headers } = await Promise.race([answering, gone]);
  if (!body) return new Response(null, { status, headers });
  const from = body.getReader();
  const heard = new ReadableStream<Uint8Array>({
    async pull(to) {
      try {
        const { done, value } = await Promise.race([from.read(), gone]);
        if (done) to.close();
        else to.enqueue(value);
      } catch (error) {
        to.error(error);
        await from.cancel(error).catch(() => undefined);
      }
    },
    cancel: (why) => from.cancel(why),
  });
  return new Response(heard, { status, headers });
}

/** Everything a phone got for one photo. */
export class Reading {
  readonly events: readonly Event[];
  readonly refusal: z.infer<typeof ApiError> | null;
  constructor(
    readonly status: number,
    /** As it came over the line, also what the contract does not name. */
    readonly raw: string,
  ) {
    this.refusal = status === 200 ? null : ApiError.parse(JSON.parse(raw));
    this.events = status === 200 ? eventsOf(raw) : [];
  }
  private all = <T extends Event['type']>(type: T) => this.events.filter((e): e is Of<T> => e.type === type);
  get kind() {
    return this.all('kind')[0]?.kind;
  }
  get foods() {
    return this.all('item').map((e) => e.food);
  }
  get names() {
    return this.foods.map((f) => f.item.name);
  }
  get nothing() {
    return this.all('nothing')[0]?.why;
  }
  get done() {
    return this.all('done')[0];
  }
  /** Why there is no result: a refusal, or an error in the stream. */
  get failed() {
    return this.refusal?.error ?? this.all('error')[0]?.error;
  }
}

/** One block of a stream. The word after `event:` is the type inside, or an app cannot tell them apart. */
function eventsOf(stream: string): Event[] {
  return stream.split(/\r?\n\r?\n/).flatMap((block) => {
    const lines = block.split(/\r?\n/).filter((l) => l && !l.startsWith(':'));
    if (!lines.length) return [];
    const after = (field: string) => lines.filter((l) => l.startsWith(`${field}:`)).map((l) => l.slice(field.length + 1).trim());
    const event = PhotoEvent.parse(JSON.parse(after('data').join('\n')));
    if (after('event')[0] !== event.type) throw new Error(`event: ${after('event')[0]} holds a ${event.type}`);
    return [event];
  });
}

/** A row of the food index, for one serving. */
export interface Listed {
  readonly id: string;
  readonly name: string;
  readonly serving: string;
  readonly grams: number;
  readonly per: readonly [kcal: number, protein: number, carbs: number, fat: number];
}

export interface ServerPhone extends Phone {
  readonly token: string;
}

let made = 0;
/** A photo as the phone sends it, taken just now by somebody in Greenwich time. `shows` stands for the picture. */
export const photoOf = (shows = 'PICTURE', more: Partial<Photo> = {}): Photo => ({
  photoId: `photo-${(made += 1)}`,
  image: { type: 'image/jpeg', base64: base64(jpeg(shows, { width: 1568, height: 1176, details: false })) },
  takenAt: new Date().toISOString(),
  localHour: new Date().getUTCHours(),
  ...more,
});

export class PhotoServer {
  readonly db: TestD1 = emptyD1();
  readonly reader = new PretendReader();
  readonly sorter = new PretendSorter();
  readonly revenueCat = new RevenueCat();
  /** Every address the server asked, but for Apple's keys and RevenueCat. */
  readonly outside: string[] = [];
  /** Every use of a place that keeps files. */
  readonly stored: string[] = [];
  settings: Record<string, string>;

  constructor(limits: Partial<typeof LIMITS> = {}, settings: Record<string, string> = {}) {
    this.settings = { ...SETTINGS, PLAN_LIMITS: JSON.stringify({ ...LIMITS, ...limits }), ...settings };
    stopTheClock();
    onlyApple();
    const apple = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input as RequestInfo, init);
      const { hostname, origin, pathname } = new URL(request.url);
      if (hostname === 'appleid.apple.com') return apple(request);
      if (hostname === 'api.revenuecat.com') return this.revenueCat.answer(request);
      this.outside.push(origin + pathname);
      if (hostname === 'api.anthropic.com') return this.reader.answer(request);
      return Response.json({ error: 'Not in tests' }, { status: 503 });
    };
  }

  close() {
    realNetwork();
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
  clockAt = (iso: string) => jest.setSystemTime(new Date(iso));

  /** R2, which the server gets in a later release. Whatever is put there is written down. */
  private readonly files = new Proxy(
    {},
    { get: (_, name) => (name === 'then' ? undefined : async () => void this.stored.push(String(name))) },
  );

  /** One call, with whatever the server goes on to do after its answer. */
  async fetch(request: Request): Promise<Response> {
    const ctx = { waitUntil: (work: Promise<unknown>) => void this.later.push(work), passThroughOnException: () => undefined };
    return app.fetch(request, { ...this.settings, DB: this.db.forOneCall(), AI: this.sorter.binding, FILES: this.files }, ctx);
  }
  private readonly later: Promise<unknown>[] = [];
  settled = () => Promise.all(this.later);

  private request(method: string, path: string, body?: unknown, token?: string, signal?: AbortSignal) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Telic-App': '1.0.0 (1)' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return new Request(`https://telic.test${path}`, { method, headers, body: JSON.stringify(body), signal });
  }
  private async call(method: string, path: string, body?: unknown, token?: string) {
    const response = await this.fetch(this.request(method, path, body, token));
    const raw = await response.text();
    await this.settled();
    return { status: response.status, raw };
  }

  /** The food index holds these. */
  lists(...foods: readonly Listed[]) {
    for (const { id, name, serving, grams, per } of foods)
      this.db.rows(
        `INSERT INTO foods (id, source, kind, name, brand, serving_label, serving_g, kcal, protein_g, carbs_g, fat_g, confirmed, checked_at)
         VALUES (?, 'usda', 'basic', ?, NULL, ?, ?, ?, ?, ?, ?, 1, '2026-12-01')`,
        ...[id, name, serving, grams, ...per],
      );
  }

  /** A fresh install that said yes to these. */
  async phone(...yes: ConsentKind[]): Promise<ServerPhone> {
    const { status, raw } = await this.call('POST', '/v1/devices', { adult: true });
    if (status !== 201) throw new Error(`POST /v1/devices answered ${status}, not 201`);
    const phone = this.phoneWith((JSON.parse(raw) as { token: string }).token);
    for (const kind of yes) await phone.answer(kind, true, YES_AT);
    return phone;
  }
  phoneWith(token: string): ServerPhone {
    const send: Phone['send'] = async (method, path, body) => {
      const { status, raw } = await this.call(method, path, body, token);
      return { status, body: raw ? JSON.parse(raw) : null };
    };
    return {
      token,
      send,
      answer: (kind, granted, at, wording = '2026-12-30') =>
        send('PUT', '/v1/consents', { consents: [{ kind, granted, at, wording }] }),
    };
  }
  signIn = (phone: ServerPhone, appleId: string) => signIn(phone, appleId);

  /** The phone sends one photo and reads the answer to its end. */
  async read(phone: Pick<ServerPhone, 'token'>, photo: unknown = photoOf()): Promise<Reading> {
    const { status, raw } = await this.call('POST', '/v1/foods/photo', photo, phone.token);
    return new Reading(status, raw);
  }

  /** The same, by a phone that stops listening after so many seconds. For after `holdTime`. */
  async readAndGo(phone: Pick<ServerPhone, 'token'>, afterSec: number): Promise<void> {
    const line = new AbortController();
    setTimeout(() => line.abort(new DOMException('The phone is gone', 'AbortError')), afterSec * 1000);
    const request = this.request('POST', '/v1/foods/photo', photoOf(), phone.token, line.signal);
    await heardBy(line.signal, this.fetch(request))
      .then((heard) => heard.text())
      .catch(() => undefined);
  }

  person(phone: Pick<ServerPhone, 'token'>): string {
    const hash = createHash('sha256').update(phone.token).digest('hex');
    return String(this.db.rows('SELECT person_id FROM devices WHERE token_hash = ?', hash)[0]?.person_id);
  }

  /** Somebody buys, and the app asks the server to look again. Stops the test when the server does not say Pro after it. */
  async buys(phone: ServerPhone, bought = MONTHLY) {
    this.revenueCat.knows(this.person(phone), bought);
    const answer = await phone.send('POST', '/v1/plan/refresh');
    if (answer.status !== 200) throw new Error(`POST /v1/plan/refresh answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    if (Me.parse(answer.body).plan !== 'pro') throw new Error('Bought, and the server does not say Pro');
  }

  /** How many photos count for this person, as their plan page shows it. */
  async counted(phone: ServerPhone) {
    return Me.parse((await phone.send('GET', '/v1/me')).body).photos.used;
  }

  /** No model was asked about a photo. */
  expectNobodySawIt() {
    expect(this.reader.asked).toHaveLength(0);
    expect(this.sorter.sent).toEqual([]);
  }
}

/** From here on time passes only with `wait`. */
export function holdTime() {
  jest.useFakeTimers({
    now: Date.now(),
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  // Node's own AbortSignal.timeout does not follow the clock of the test.
  jest.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new DOMException('Timed out', 'TimeoutError')), ms);
    return stop.signal;
  });
}
const breathe = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise<void>((go) => setImmediate(go));
};
/** Lets this many seconds go by, without a wait for the person who runs the tests. */
export async function wait(sec: number) {
  await breathe();
  for (let gone = 0; gone < sec * 1000; gone += 250) {
    await jest.advanceTimersByTimeAsync(250);
    await breathe();
  }
}
