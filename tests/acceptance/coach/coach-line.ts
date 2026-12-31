import type { z } from 'zod';

import { ERRORS, type ErrorCode } from '@/contracts/api/errors';
import { CoachEvent, CoachResults, CoachTurn } from '@/contracts/api/payloads';

/**
 * The coach's end of the line, played by the test: the two calls of src/contracts/api/endpoints.ts, with nothing behind
 * them that thinks. A test says which events come back, and then looks at what the phone sent and what a person can see.
 *
 * It holds the phone to the contract. A message that does not fit, or one from somebody the real server has no yes from, is
 * refused and written down in `wrong`. The same message sent twice gets the same answer and is counted once.
 */
export type Turn = z.infer<typeof CoachTurn>;
export type Event = z.infer<typeof CoachEvent>;

export interface Answer {
  readonly events: readonly Event[];
  /**
   * How the line breaks after these events. `ends`: it is over, with no word about it. `drops`: the connection is lost.
   * `halfway`: the same, in the middle of the next event, a card.
   */
  readonly breaks?: 'ends' | 'drops' | 'halfway';
  /** The connection is lost after so many of them, although the coach went on to the end. */
  readonly breaksAfter?: number;
  /** What comes after this many events waits. */
  readonly holds?: { readonly after: number; readonly until: Promise<unknown> };
  /** The answer comes in pieces of so many bytes, wherever a letter ends. */
  readonly bytes?: number;
  /** Lines that are no event of ours, before the last event. */
  readonly noise?: string;
}
type Step = Answer | { readonly refuses: ErrorCode } | { readonly nothing: 'arrives back' | 'readable' };

/** Time goes on: two messages are never written in the same moment, and an answer takes a while. */
export const timePasses = (ms = 1000) => jest.setSystemTime(Date.now() + ms);

/** An answer in words, whole. */
export const says = (...pieces: string[]): Answer => ({ events: [START, ...words(...pieces), DONE] });
export const START: Event = { type: 'start', turnId: 'set-by-the-line', tier: 'full' };
export const DONE: Event = { type: 'done', tier: 'full', stop: 'end', left: null };
export const words = (...pieces: string[]): Event[] => pieces.map((text) => ({ type: 'delta', text }));

const asLines = (event: Event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

export class CoachLine {
  /** Every message that arrived, also the ones that came twice. */
  readonly turns: Turn[] = [];
  /** What the phone found when the coach looked something up. */
  readonly found: z.infer<typeof CoachResults>['results'][] = [];
  /** What the phone did that the contract does not allow. Empty after every test. */
  readonly wrong: string[] = [];
  /** Answers that are on their way now, and the most there ever were at once. */
  underWay = 0;
  mostAtOnce = 0;
  /** Lines the phone closed before the answer was over. */
  hungUp = 0;
  private queue: Step[] = [];
  private readonly given = new Map<string, Answer>();

  /** The next answers, in this order. After them it says "Noted." */
  next(...steps: Step[]) {
    this.queue = steps;
  }
  /** Every message, once. */
  get messages(): Turn[] {
    return [...new Map(this.turns.map((t) => [t.turnId, t])).values()];
  }

  async answer(request: Request, agreed: () => Promise<boolean>): Promise<Response> {
    const { pathname } = new URL(request.url);
    const body: unknown = JSON.parse((await request.text()) || 'null');
    if (!(await agreed())) return this.refuse('consent_required', `${pathname} without a yes on the server`);
    const results = /^\/v1\/coach\/turns\/([^/]+)\/results$/.exec(pathname);
    if (results) {
      const read = CoachResults.safeParse(body);
      if (!read.success) return this.refuse('bad_request', `results: ${read.error.message}`);
      this.found.push(read.data.results);
      return this.play(this.queue.shift() ?? says('Noted.'), decodeURIComponent(results[1]!), request.signal);
    }
    if (pathname !== '/v1/coach/turns') return this.refuse('not_found', `there is no ${pathname}`);
    const read = CoachTurn.safeParse(body);
    if (!read.success) return this.refuse('bad_request', `a message: ${read.error.message}`);
    this.turns.push(read.data);
    const { turnId } = read.data;
    const before = this.given.get(turnId);
    // Asked again, it is the stored answer, whole.
    const step = before ? { events: before.events } : (this.queue.shift() ?? says('Noted.'));
    if ('events' in step && step.events.at(-1)?.type === 'done') this.given.set(turnId, step);
    return this.play(step, turnId, request.signal);
  }

  private refuse(error: ErrorCode, wrong?: string): Response {
    if (wrong) this.wrong.push(wrong);
    return Response.json(
      { error, message: 'For the log only', requestId: 'req-1', ...(error === 'consent_required' && { consent: 'coach' }) },
      { status: ERRORS[error].status },
    );
  }

  private play(step: Step, turnId: string, signal: AbortSignal): Response {
    if ('refuses' in step) return this.refuse(step.refuses);
    if ('nothing' in step) {
      if (step.nothing === 'readable') return new Response('<html>Error 520</html>', { status: 520 });
      this.given.set(turnId, says('Noted.'));
      throw new TypeError('Network request failed');
    }
    return new Response(this.stream(step, turnId, signal), { headers: { 'Content-Type': 'text/event-stream' } });
  }

  private stream(
    { events, breaksAfter = events.length, breaks, holds, bytes, noise = '' }: Answer,
    turnId: string,
    signal: AbortSignal,
  ) {
    this.underWay += 1;
    this.mostAtOnce = Math.max(this.mostAtOnce, this.underWay);
    let open = true;
    const over = (hungUp = false) => {
      if (!open) return;
      open = false;
      this.underWay -= 1;
      if (hungUp) this.hungUp += 1;
    };
    const closed = new Promise<void>((go) => signal.addEventListener('abort', () => go(), { once: true }));
    async function* lines() {
      yield ': ping\n\n';
      for (const [i, event] of events.slice(0, breaksAfter).entries()) {
        if (holds && i === holds.after) await Promise.race([holds.until, closed]);
        if (i === events.length - 1) yield noise;
        // The answer is over with its last event, whether or not the phone waits for the line to close.
        if (event.type === 'done') over();
        yield asLines(event.type === 'start' ? { ...event, turnId } : event);
      }
      if (breaks === 'halfway') yield 'event: card\ndata: {"type":"card","change":{"id":"half-a-card","ar';
    }
    async function* pieces() {
      for await (const line of lines()) {
        const all = new TextEncoder().encode(line);
        const size = bytes ?? Math.max(1, all.length);
        for (let i = 0; i < all.length; i += size) yield all.slice(i, i + size);
      }
    }
    const from = pieces();
    return new ReadableStream<Uint8Array>({
      async pull(to) {
        const { done, value } = await from.next();
        if (signal.aborted) {
          over(true);
          to.error(new DOMException('Aborted', 'AbortError'));
        } else if (!done) {
          timePasses(5);
          to.enqueue(value);
        } else {
          over();
          if (breaks === 'drops' || breaks === 'halfway' || breaksAfter < events.length)
            to.error(new TypeError('The network connection was lost'));
          else to.close();
        }
      },
      cancel: () => over(true),
    });
  }
}
