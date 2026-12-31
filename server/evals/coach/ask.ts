import { AsyncLocalStorage } from 'node:async_hooks';

import type { z } from 'zod';

import { ENDPOINTS } from '../../../src/contracts/api/endpoints';
import { CoachEvent, type CoachResults, type CoachTurn, type ConsentPut } from '../../../src/contracts/api/payloads';
import { emptyD1, type TestD1 } from '../../../tests/acceptance/data/d1';
import worker from '../../src/index';

import { PaidFailure, type Ask, type Event, type Question } from './run';

/**
 * One message to the coach, through our own server code, started here in this process. Every message gets an empty database
 * and a new person, so nothing one answer left behind changes the next: no message counted, no change refused before.
 */
type Settings = Readonly<Record<string, string | undefined>>;
type Turn = z.infer<typeof CoachTurn>;
type Body = Turn | z.input<typeof CoachResults> | z.input<typeof ConsentPut> | { adult: true };

const ANSWER_WITHIN_MS = 120_000;
const BEFORE_TRYING_AGAIN_MS = 3_000;
/** More lookups than the coach may do in one answer (docs/specs/coach.md, 8.2). */
const MOST_LOOKUPS = 8;
/** So many answers in a row that never came mean that something is not set up. Asking on would only cost time and money. */
const GIVE_UP_AFTER = 5;

const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));

/** The events of a stream, in order. What the app does not know it skips, and so does this. */
export function eventsOf(stream: string): Event[] {
  return stream.split(/\r?\n\r?\n/).flatMap((block) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n');
    if (!data) return [];
    const event: unknown = JSON.parse(data);
    const known = CoachEvent.safeParse(event);
    if (known.success) return [known.data];
    const type = (event as { type?: unknown } | null)?.type;
    if (CoachEvent.options.some((o) => o.shape.type.value === type)) throw new Error(`An event out of shape: ${String(type)}`);
    return [];
  });
}

/** Counts the calls our server makes to a model while it answers one message. */
const answering = new AsyncLocalStorage<{ calls: number }>();
function countModelCalls() {
  const real = globalThis.fetch;
  globalThis.fetch = (to, init) => {
    const mine = answering.getStore();
    if (mine && new URL(to instanceof Request ? to.url : to).hostname === 'api.anthropic.com') mine.calls += 1;
    return real(to, init);
  };
}

export function askOurServer(settings: Settings, capMicroUsd: number, server: Pick<typeof worker, 'fetch'> = worker): Ask {
  countModelCalls();
  const env = {
    ...settings,
    ...Object.fromEntries(
      Object.values(ENDPOINTS).map((e) => [`PER_MINUTE_${e.perMinute.limit}`, { limit: async () => ({ success: true }) }]),
    ),
    // Made up, and wide enough that no guard but the one on money can answer in place of the coach.
    PLAN_LIMITS: JSON.stringify({
      tasteMessages: 100,
      tastePhotos: 100,
      messagesADay: 100,
      photosADay: 100,
      lighterAfterMicroUsd: capMicroUsd,
      stopADayMicroUsd: capMicroUsd,
      foundingEndsAt: null,
    }),
  };

  let givenUp: string | null = null;
  let inARow = 0;

  /** A phone of somebody new, who said yes to the coach. */
  async function newPhone(db: TestD1, withPhoto: boolean) {
    let token = '';
    const send = async (method: string, path: string, body: Body) => {
      const request = new Request(`https://telic.test${path}`, {
        method,
        headers: { 'X-Telic-App': '1.0.0 (1)', ...(token && { Authorization: `Bearer ${token}` }) },
        body: JSON.stringify(body),
      });
      const response = await server.fetch(request, { ...env, DB: db } as unknown as Parameters<typeof worker.fetch>[1]);
      const text = await response.text();
      if (response.ok) return text;
      throw new Error(`our server said ${response.status} ${/"error":\s*"(\w+)"/.exec(text)?.[1] ?? ''}`.trim());
    };
    token = (JSON.parse(await send('POST', '/v1/devices', { adult: true })) as { token: string }).token;
    const kinds = withPhoto ? (['coach', 'food_photo'] as const) : (['coach'] as const);
    const at = new Date().toISOString();
    await send('PUT', '/v1/consents', { consents: kinds.map((kind) => ({ kind, granted: true, at, wording: 'eval' })) });
    return send;
  }

  async function answer(send: Awaited<ReturnType<typeof newPhone>>, turn: Turn, facts: Question['facts']): Promise<Event[]> {
    const events = eventsOf(await send('POST', '/v1/coach/turns', turn));
    for (let lookups = 0; ; lookups += 1) {
      const last = events.at(-1);
      if (last?.type !== 'need') return events;
      if (lookups === MOST_LOOKUPS) throw new Error('it never stopped looking things up');
      const results = last.calls.map(({ callId, tool }) => ({
        callId,
        ok: facts[tool] !== undefined,
        content: facts[tool] ?? 'Nothing is stored for this.',
      }));
      events.push(...eventsOf(await send('POST', `/v1/coach/turns/${turn.turnId}/results`, { results })));
    }
  }

  /**
   * As the app does on Try again: once more, with the same id. That the service was busy says nothing about the coach, so the
   * error goes. What arrived before it stays on the screen, so it is judged with the rest.
   */
  async function answerOrTryAgain(db: TestD1, turn: Turn, facts: Question['facts']): Promise<Event[]> {
    const send = await newPhone(db, turn.image !== null);
    const events = await answer(send, turn, facts);
    const last = events.at(-1);
    if (last?.type !== 'error' || !last.again) return events;
    await wait(BEFORE_TRYING_AGAIN_MS);
    return [...events.slice(0, -1), ...(await answer(send, turn, facts))];
  }

  return async (turn, facts) => {
    if (givenUp) throw new PaidFailure(givenUp, 0);
    const db = emptyD1();
    const cost = () => Number(db.rows('SELECT coalesce(sum(micro_usd), 0) AS spent FROM spend_days')[0]?.spent ?? 0);
    const mine = { calls: 0 };

    let late: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<never>((_, stop) => {
      late = setTimeout(() => stop(new Error('no answer in time')), ANSWER_WITHIN_MS);
    });
    try {
      const events = await Promise.race([tooLate, answering.run(mine, () => answerOrTryAgain(db, turn, facts))]);
      const last = events.at(-1)?.type;
      if (last === 'error') failed('the coach could not answer');
      else inARow = 0;
      // A cost nobody writes down is a cap that never stops anything.
      if (last !== 'error' && mine.calls > 0 && cost() === 0) {
        givenUp = 'our server called a model and wrote no cost into spend_days, so nothing more is asked';
        throw new Error(givenUp);
      }
      return { events, microUsd: cost() };
    } catch (failure) {
      const why = failure instanceof Error ? failure.message : String(failure);
      failed(why);
      throw new PaidFailure(why, cost());
    } finally {
      clearTimeout(late);
    }
  };

  function failed(why: string) {
    inARow += 1;
    if (inARow >= GIVE_UP_AFTER) givenUp ??= `${why}, ${GIVE_UP_AFTER} times in a row, so nothing more is asked`;
  }
}
