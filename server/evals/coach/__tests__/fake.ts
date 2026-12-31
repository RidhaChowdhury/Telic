import type { CoachToolName } from '../../../../src/contracts/coach/tools';
import worker from '../../../src/index';
import type { Event } from '../run';

/** What the tests answer with in place of the coach. No model is called. */
export const start: Event = { type: 'start', turnId: 'turn-1', tier: 'full' };
export const done: Event = { type: 'done', tier: 'full', stop: 'end', left: 3 };
export const delta = (text: string): Event => ({ type: 'delta', text });
type Card = Extract<Event, { type: 'card' }>;
export const card = (tool: CoachToolName, input: unknown, more: Partial<Card['change']> = {}): Event => ({
  type: 'card',
  hold: true,
  change: {
    id: 'change-1',
    at: '2026-12-30T18:00:00.000Z',
    by: 'coach',
    area: 'week',
    tool,
    input,
    summary: 'A change',
    why: null,
    permission: 'ask',
    status: 'waiting',
    decidedAt: null,
    putBackAt: null,
    after: [],
    before: [],
    ...more,
  },
});
export const show = (tool: CoachToolName, input: unknown): Event => ({ type: 'show', tool, input });

/** Our server with an invented coach in it. Devices and consents go to the real code. */
export type Env = Parameters<typeof worker.fetch>[1];
export type Leg = (call: { path: string; body: unknown; env: Env }) => Promise<Response>;
export const line = (event: Event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
export const stream = (...events: Event[]) => new Response(`: ping\n\n${events.map(line).join('')}`);
export const says = (text: string) => stream(start, delta(text), done);
/** The connection to the model is lost, after the words that had arrived. */
export const broken = (again: boolean, ...before: Event[]) =>
  stream(start, ...before, { type: 'error', error: 'upstream', message: 'Busy', again });

export const spends = (env: Env, microUsd: number) =>
  env.DB.prepare(
    "INSERT INTO spend_days (day, micro_usd) VALUES ('2026-12-30', ?1) ON CONFLICT (day) DO UPDATE SET micro_usd = micro_usd + ?1",
  )
    .bind(microUsd)
    .run();

export const withCoach = (leg: Leg) => ({
  fetch: jest.fn(async (request: Request, env: Env) => {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/v1/coach/turns')) return worker.fetch(request, env);
    return leg({ path: pathname, body: await request.json(), env });
  }),
});
