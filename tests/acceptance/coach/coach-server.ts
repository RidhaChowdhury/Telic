import { createHash } from 'node:crypto';

import type { z } from 'zod';

import { ApiError } from '@/contracts/api/errors';
import { CoachEvent, Me } from '@/contracts/api/payloads';
import type { CoachToolName } from '@/contracts/coach/tools';
import type { ConsentKind } from '@/contracts/consent';

import worker from '../../../server/src/index';
import { onlyApple, realNetwork, signIn } from '../data/apple';
import { emptyD1, type TestD1 } from '../data/d1';
import { stopTheClock, type Answer, type Phone } from '../data/server';
import { RevenueCat, REVENUECAT_KEY, type Purchase } from '../paying/revenuecat';

import { EXERCISES, turnOf, WEEK, type Turn } from './coach-people';
import { BIG, call, LIGHTER, MODEL_KEY, PretendModel, PretendSorter, type ToolCall } from './pretend-models';

/**
 * Our own server with a pretended coach model, sorting model and RevenueCat beside it, called the way a phone calls it.
 *
 * Settings have the names of docs/ENV_SETUP.md. One is new: `AI_PRICES`, what a token of each model costs, in millionths, as
 * { [model]: { input, output } }. The repository may not hold a price, so the server gets it as a secret, like PLAN_LIMITS. The
 * ones here are invented. Memory (COACH_MEMORY_ON) is off, because it is the task of S6-06.
 */
export const LIMITS = {
  tasteMessages: 50,
  tastePhotos: 50,
  messagesADay: 50,
  photosADay: 50,
  lighterAfterMicroUsd: 1_000_000_000,
  stopADayMicroUsd: 1_000_000_000,
  foundingEndsAt: null as string | null,
};
const SETTINGS: Readonly<Record<string, string>> = {
  APPLE_AUDIENCE: 'com.telic.ios',
  COACH_ON: '1',
  COACH_MEMORY_ON: '0',
  COACH_MODEL: BIG,
  PHOTO_MODEL: BIG,
  ANTHROPIC_API_KEY: MODEL_KEY,
  REVENUECAT_SECRET_KEY: REVENUECAT_KEY,
  REVENUECAT_WEBHOOK_SECRET: 'webhook-secret-for-tests',
  AI_PRICES: JSON.stringify({ [BIG]: { input: 1, output: 1 }, [LIGHTER]: { input: 1, output: 1 } }),
};
const YES_AT = '2026-12-30T07:00:00.000Z';

const app = worker as unknown as { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };

export type Event = z.infer<typeof CoachEvent>;
type Of<T extends Event['type']> = Extract<Event, { type: T }>;
/** What the phone finds when the coach looks something up. Everything else is "Nothing is stored for this." */
export type Facts = Readonly<Partial<Record<CoachToolName, string>>>;

/** One block of a stream. The word after `event:` is the type inside, or an app cannot tell them apart. */
export function eventsOf(stream: string): Event[] {
  return stream.split(/\r?\n\r?\n/).flatMap((block) => {
    const lines = block.split(/\r?\n/).filter((l) => l && !l.startsWith(':'));
    if (!lines.length) return [];
    const after = (field: string) => lines.filter((l) => l.startsWith(`${field}:`)).map((l) => l.slice(field.length + 1).trim());
    const event = CoachEvent.parse(JSON.parse(after('data').join('\n')));
    if (after('event')[0] !== event.type) throw new Error(`event: ${after('event')[0]} holds a ${event.type}`);
    return [event];
  });
}

/** Everything a phone got for one message, the parts after its lookups too. */
export class Reply {
  constructor(
    readonly status: number,
    /** The refusal, when there was no stream. */
    readonly refusal: z.infer<typeof ApiError> | null,
    readonly events: readonly Event[],
  ) {}
  private all = <T extends Event['type']>(type: T) => this.events.filter((e): e is Of<T> => e.type === type);
  /** The words the person reads. */
  get said() {
    return this.all('delta')
      .map((e) => e.text)
      .join('');
  }
  get cards() {
    return this.all('card');
  }
  get help() {
    return this.all('safety').map((e) => e.kind);
  }
  get lookups() {
    return this.all('need').flatMap((e) => e.calls);
  }
  get shown() {
    return this.all('show').map((e) => e.tool);
  }
  /** Which model says it answered: at the start and at the end. */
  get tiers() {
    return [...this.all('start'), ...this.all('done')].map((e) => e.tier);
  }
  get done() {
    return this.all('done')[0];
  }
  get last() {
    return this.events.at(-1);
  }
}

export interface CoachPhone extends Phone {
  readonly token: string;
  /** Sends one message and looks up everything the coach asks for, until the answer ends. */
  ask(turn: Turn | string, facts?: Facts): Promise<Reply>;
  /** Sends the message and nothing more. */
  start(turn: Turn): Promise<Reply>;
  /** Answers the lookups of a message. */
  found(turnId: string, results: readonly { callId: string; ok: boolean; content: string }[]): Promise<Reply>;
}

export const MONTHLY: Purchase = { product: 'pro_monthly', until: '2027-01-30T17:55:00.000Z' };
/** More lookups in one answer than the coach may do. A coach that never stops stops the test. */
const MOST_LOOKUPS = 8;

export class CoachServer {
  readonly db: TestD1 = emptyD1();
  readonly model = new PretendModel();
  readonly sorter = new PretendSorter();
  readonly revenueCat = new RevenueCat();
  /** Every address the server asked that is not Anthropic, Apple or RevenueCat. */
  readonly elsewhere: string[] = [];
  settings: Record<string, string>;

  constructor(limits: Partial<typeof LIMITS> = {}, settings: Record<string, string> = {}) {
    this.settings = { ...SETTINGS, PLAN_LIMITS: JSON.stringify({ ...LIMITS, ...limits }), ...settings };
    stopTheClock();
    onlyApple();
    const apple = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input as RequestInfo, init);
      const { hostname } = new URL(request.url);
      if (hostname === 'api.anthropic.com') return this.model.answer(request);
      if (hostname === 'api.revenuecat.com') return this.revenueCat.answer(request);
      if (hostname === 'appleid.apple.com') return apple(request);
      this.elsewhere.push(request.url);
      return Response.json({ error: 'Not in tests' }, { status: 503 });
    };
  }

  close() {
    realNetwork();
    jest.useRealTimers();
  }
  clockAt = (iso: string) => jest.setSystemTime(new Date(iso));

  /** The answer as it comes, before anybody has read it. Work after the answer is waited for by `settled`. */
  async open(method: string, path: string, body?: unknown, token?: string) {
    const later: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => void later.push(work), passThroughOnException: () => undefined };
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Telic-App': '1.0.0 (1)' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const request = new Request(`https://telic.test${path}`, { method, headers, body: JSON.stringify(body) });
    const env = { ...this.settings, DB: this.db.forOneCall(), AI: this.sorter.binding };
    const response = await app.fetch(request, env, ctx);
    return { response, settled: () => Promise.all(later) };
  }

  private async call(method: string, path: string, body?: unknown, token?: string): Promise<Answer> {
    const { response, settled } = await this.open(method, path, body, token);
    const text = await response.text();
    await settled();
    try {
      return { status: response.status, body: JSON.parse(text) };
    } catch {
      return { status: response.status, body: text };
    }
  }

  private async reply(path: string, body: unknown, token: string): Promise<Reply> {
    const answer = await this.call('POST', path, body, token);
    return answer.status === 200
      ? new Reply(200, null, eventsOf(String(answer.body)))
      : new Reply(answer.status, ApiError.parse(answer.body), []);
  }

  /** A fresh install that said yes to these. */
  async phone(...yes: ConsentKind[]): Promise<CoachPhone> {
    const made = await this.call('POST', '/v1/devices', { adult: true });
    if (made.status !== 201) throw new Error(`POST /v1/devices answered ${made.status}, not 201`);
    const { token } = made.body as { token: string };
    const phone: CoachPhone = {
      token,
      send: (method, path, body) => this.call(method, path, body, token),
      answer: (kind, granted, at, wording = '2026-12-30') =>
        phone.send('PUT', '/v1/consents', { consents: [{ kind, granted, at, wording }] }),
      start: (turn) => this.reply('/v1/coach/turns', turn, token),
      found: (turnId, results) => this.reply(`/v1/coach/turns/${turnId}/results`, { results }, token),
      ask: async (asked, facts = {}) => {
        const turn = typeof asked === 'string' ? turnOf(asked) : asked;
        let reply = await phone.start(turn);
        const events = [...reply.events];
        for (let lookups = 0; reply.last?.type === 'need'; lookups += 1) {
          if (lookups === MOST_LOOKUPS) throw new Error('The coach never stopped looking things up');
          reply = await phone.found(
            turn.turnId,
            reply.last.calls.map(({ callId, tool }) => ({
              callId,
              ok: facts[tool] !== undefined,
              content: facts[tool] ?? 'Nothing is stored for this.',
            })),
          );
          events.push(...reply.events);
        }
        return new Reply(reply.status, reply.refusal, events);
      },
    };
    for (const kind of yes.length ? yes : (['coach'] as const)) await phone.answer(kind, true, YES_AT);
    return phone;
  }

  signIn = (phone: CoachPhone, appleId: string) => signIn(phone, appleId);

  person(phone: CoachPhone): string {
    const hash = createHash('sha256').update(phone.token).digest('hex');
    return String(this.db.rows('SELECT person_id FROM devices WHERE token_hash = ?', hash)[0]?.person_id);
  }

  /** Somebody buys, and the app asks the server to look again. Stops the test when the server does not say Pro after it. */
  async buys(phone: CoachPhone, bought = MONTHLY) {
    this.revenueCat.knows(this.person(phone), bought);
    const answer = await phone.send('POST', '/v1/plan/refresh');
    if (answer.status !== 200) throw new Error(`POST /v1/plan/refresh answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    if (Me.parse(answer.body).plan !== 'pro') throw new Error('Bought, and the server does not say Pro');
  }

  async me(phone: CoachPhone) {
    return Me.parse((await phone.send('GET', '/v1/me')).body);
  }

  /** The model looks up the week and the exercises, as it has to before it may name one, and then proposes these. */
  proposes(...calls: ToolCall[]) {
    this.model.says(
      { calls: [call('get_week_plan', { weekStart: '2026-12-28' }), findExercises] },
      { calls },
      { text: 'Tell me if that suits you.' },
    );
  }
}

const findExercises = call('find_exercises', { like: null, muscles: [], avoidArea: null });
/** What the phone answers to those two lookups. */
export const PLAN: Facts = { get_week_plan: WEEK, find_exercises: EXERCISES };
