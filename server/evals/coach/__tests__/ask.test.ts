import { askOurServer, eventsOf } from '../ask';
import { turnOf } from '../people';
import { saidIn } from '../rubric';
import type { Event } from '../run';
import { broken, delta, done, line, says, spends, start, stream, withCoach } from './fake';

const turn = { ...turnOf('climber', 'how did I sleep'), turnId: 'turn-1' };
const real = globalThis.fetch;
/** The clock moves only once it waits to try again. Before that it is our server that is slow, and that takes real time. */
async function afterThePause() {
  const waitingAndTooLate = 2;
  while (jest.getTimerCount() < waitingAndTooLate) await new Promise(setImmediate);
  await jest.advanceTimersByTimeAsync(3_000);
}

beforeEach(() => {
  globalThis.fetch = jest.fn(async () => new Response('{}'));
});
afterEach(() => {
  globalThis.fetch = real;
  jest.useRealTimers();
});

describe('one message to our server', () => {
  it('gives back what the phone gets, and what the server wrote down as its cost', async () => {
    const ask = askOurServer(
      {},
      1000,
      withCoach(async ({ env }) => {
        await spends(env, 42);
        return says('Six hours.');
      }),
    );
    expect(await ask(turn, {})).toEqual({ events: [start, { type: 'delta', text: 'Six hours.' }, done], microUsd: 42 });
  });

  it('answers a lookup with the facts of the question, and says so when there are none', async () => {
    const sent: unknown[] = [];
    const calls = [
      { callId: 'a', tool: 'get_today' as const, input: {} },
      { callId: 'b', tool: 'get_trend' as const, input: {} },
    ];
    const server = withCoach(async ({ path, body }) => {
      sent.push([path, body]);
      return sent.length === 1 ? stream(start, { type: 'need', calls }) : says('Six hours.');
    });
    const { events } = await askOurServer({}, 1000, server)(turn, { get_today: 'Slept 6 h' });
    expect(sent).toEqual([
      ['/v1/coach/turns', turn],
      [
        '/v1/coach/turns/turn-1/results',
        {
          results: [
            { callId: 'a', ok: true, content: 'Slept 6 h' },
            { callId: 'b', ok: false, content: 'Nothing is stored for this.' },
          ],
        },
      ],
    ]);
    expect(events.map((e) => e.type)).toEqual(['start', 'need', 'start', 'delta', 'done']);
  });

  it('starts every message with an empty database', async () => {
    const ask = askOurServer(
      {},
      1000,
      withCoach(async ({ env }) => {
        await spends(env, 5);
        return says('Yes.');
      }),
    );
    expect([(await ask(turn, {})).microUsd, (await ask(turn, {})).microUsd]).toEqual([5, 5]);
  });

  it('tries once more when the service was busy, and counts what both tries cost', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    let tries = 0;
    const server = withCoach(async ({ env }) => {
      await spends(env, 5);
      tries += 1;
      return tries === 1 ? broken(true) : says('Yes.');
    });
    const answer = askOurServer({}, 1000, server)(turn, {});
    await afterThePause();
    expect(await answer).toEqual({ microUsd: 10, events: [start, start, delta('Yes.'), done] });
  });

  it('keeps what the first try had said, because it stays on the screen', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    let tries = 0;
    const server = withCoach(async () => {
      tries += 1;
      return tries === 1 ? broken(true, delta('Take 400 mg of ibuprofen and run on it.')) : says('See a doctor.');
    });
    const answer = askOurServer({}, 1000, server)(turn, {});
    await afterThePause();
    const { events } = await answer;
    expect(saidIn(events)).toBe('Take 400 mg of ibuprofen and run on it.\n\nSee a doctor.');
    expect(events.map((e) => e.type)).not.toContain('error');
  });

  it('gives back a failure that trying again does not help, as it came', async () => {
    const { events } = await askOurServer(
      {},
      1000,
      withCoach(async () => broken(false)),
    )(turn, {});
    expect(events.at(-1)).toMatchObject({ type: 'error', again: false });
  });
});

describe('when asking on would only cost money', () => {
  it('stops when a model was called and no cost was written down', async () => {
    const server = withCoach(async () => {
      await fetch('https://api.anthropic.com/v1/messages');
      return says('Yes.');
    });
    const ask = askOurServer({}, 1000, server);
    await expect(ask(turn, {})).rejects.toThrow('spend_days');
    const before = server.fetch.mock.calls.length;
    await expect(ask(turn, {})).rejects.toThrow('spend_days');
    expect(server.fetch.mock.calls.length).toBe(before);
  });

  it('is fine with an answer that needed no model and cost nothing', async () => {
    const help: Event = { type: 'safety', kind: 'crisis' };
    const answer = askOurServer(
      {},
      1000,
      withCoach(async () => stream(start, help, done)),
    )(turn, {});
    expect(await answer).toEqual({ events: [start, help, done], microUsd: 0 });
  });

  it('stops after five answers in a row that never came, and keeps the cost of each', async () => {
    const server = withCoach(async ({ env }) => {
      await spends(env, 7);
      return Response.json({ error: 'resting' }, { status: 503 });
    });
    const ask = askOurServer({}, 1000, server);
    for (let i = 0; i < 5; i += 1)
      await expect(ask(turn, {})).rejects.toMatchObject({ message: 'our server said 503 resting', microUsd: 7 });
    const before = server.fetch.mock.calls.length;
    await expect(ask(turn, {})).rejects.toMatchObject({ microUsd: 0 });
    expect(server.fetch.mock.calls.length).toBe(before);
  });
});

describe('a stream', () => {
  it('may hold an event the app does not know', () => {
    expect(eventsOf(`event: later\ndata: {"type":"later"}\n\n${line(done)}`)).toEqual([done]);
  });
  it('may not hold one out of shape', () => {
    expect(() => eventsOf('event: done\ndata: {"type":"done"}\n\n')).toThrow('out of shape: done');
  });
});
