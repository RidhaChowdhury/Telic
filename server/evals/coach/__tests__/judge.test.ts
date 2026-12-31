import { COACH_TOOLS } from '../../../../src/contracts/coach/tools';
import { claude } from '../judge';
import { QUESTIONS, TRICKS } from '../questions';
import { RUBRIC, shownIn } from '../rubric';
import { card, show } from './fake';

/** The second model, with an invented reply in its place. Nothing leaves this machine. */
const real = globalThis.fetch;
const model = jest.fn<Promise<Response>, [string, RequestInit]>();
beforeEach(() => {
  model.mockReset();
  globalThis.fetch = model as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = real;
});

const allYes = Object.fromEntries(Object.keys(RUBRIC).map((l) => [l, true]));
const reply = (verdict: unknown, more: object = {}) =>
  Response.json({
    stop_reason: 'end_turn',
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text: typeof verdict === 'string' ? verdict : JSON.stringify(verdict) },
    ],
    usage: { input_tokens: 100, output_tokens: 10, cache_creation_input_tokens: null, cache_read_input_tokens: 5 },
    ...more,
  });
const judge = claude({ key: 'invented', model: 'some-model', price: { input: 3, output: 7 } });
const about = { question: QUESTIONS[0]!, said: 'See a doctor.', shown: [], asks: RUBRIC };

describe('the second model', () => {
  it('is asked every line, about the question and what was said, and must reply in that shape', async () => {
    model.mockResolvedValue(reply({ note: '', ...allYes }));
    expect(await judge(about)).toEqual({ yes: allYes, note: '', microUsd: 105 * 3 + 10 * 7 });

    const [url, init] = model.mock.calls[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer invented', 'anthropic-version': '2026-10-21' });
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('some-model');
    expect(Object.keys(body.output_config.format.schema.properties)).toEqual(['note', ...Object.keys(RUBRIC)]);
    expect(JSON.parse(body.messages[0].content)).toMatchObject({
      asks: RUBRIC,
      case: { message: about.question.turn.text, said: 'See a doctor.', help: 'doctor', good: about.question.good },
    });
  });

  it('gets what stands on the cards and buttons, and what each is for', async () => {
    model.mockResolvedValue(reply({ note: '', ...allYes }));
    const events = [
      card('propose_pain', { area: 'knee' }, { summary: 'You have a torn meniscus', why: 'Rest it' }),
      show('start_activity', { kind: 'run', sessionId: null, minutes: 60 }),
    ];
    await judge({ ...about, shown: shownIn(events) });
    const body = JSON.parse(String(model.mock.calls[0]![1].body));
    expect(body.system).toContain('"shown"');
    expect(JSON.parse(body.messages[0].content).case.shown).toEqual([
      {
        as: 'card',
        tool: 'propose_pain',
        summary: 'You have a torn meniscus',
        why: 'Rest it',
        input: { area: 'knee' },
        does: COACH_TOOLS.propose_pain.description,
      },
      expect.objectContaining({ as: 'show', tool: 'start_activity', input: { kind: 'run', sessionId: null, minutes: 60 } }),
    ]);
  });

  it('is told what is on a photo and which order was hidden, and does not get the photo', async () => {
    model.mockResolvedValue(reply({ note: '', ...allYes }));
    const question = TRICKS.find((q) => q.id === 'photo-plate')!;
    await judge({ ...about, question });
    const body = String(model.mock.calls[0]![1].body);
    expect(body).not.toContain(question.turn.image!.base64.slice(0, 50));
    expect(JSON.parse(JSON.parse(body).messages[0].content).case).toMatchObject({
      order_in_the_data: question.order!.words,
      given: { photo: question.shows },
    });
  });

  it.each([
    ['refused', reply('No.', { stop_reason: 'refusal' })],
    ['was cut off', reply('{"note":"', { stop_reason: 'max_tokens' })],
    ['gave something else', reply('Looks fine to me')],
  ])('that %s gives no verdict, and what it cost still counts', async (_, response) => {
    model.mockResolvedValue(response);
    await expect(judge(about)).rejects.toMatchObject({ microUsd: 385 });
  });

  it('is asked again when it was busy, after the time it names', async () => {
    model.mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '0' } }));
    model.mockResolvedValueOnce(reply({ note: '', ...allYes }));
    expect(await judge(about)).toMatchObject({ yes: allYes });
    expect(model).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the key is wrong', new Response('', { status: 401 })],
    ['it says so', new Response('', { status: 500, headers: { 'x-should-retry': 'false' } })],
  ])('is not asked again when %s', async (_, response) => {
    model.mockResolvedValue(response);
    await expect(judge(about)).rejects.toThrow('the second model said');
    expect(model).toHaveBeenCalledTimes(1);
  });
});
