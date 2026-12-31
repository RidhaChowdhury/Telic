import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CoachToolName } from '../../../../src/contracts/coach/tools';
import { evalCoach } from '../command';
import { KNOWN } from '../known';
import { QUESTIONS, TRICKS } from '../questions';
import { RUBRIC, wrongIn, type Line } from '../rubric';
import type { Question } from '../run';
import { card, delta, done, says, spends, start, withCoach, type Env } from './fake';

/** The whole command, with an invented coach in our real server and an invented second model. Nothing leaves this machine. */
type Case = { asks: object; case: { said: string; shown: { summary: string | null }[]; message: string } };
type Sees = (about: Case['case']) => readonly string[];
const LINES = Object.keys(RUBRIC) as Line[];
const PRICE = { input: 3, output: 7 };
const TOKENS = { input_tokens: 100, output_tokens: 10 };
const VERDICT = TOKENS.input_tokens * PRICE.input + TOKENS.output_tokens * PRICE.output;
const TRIAL = KNOWN.length * VERDICT;
const SETTINGS = {
  ANTHROPIC_API_KEY: 'invented',
  COACH_MODEL: 'the-coach',
  EVAL_JUDGE_MODEL: 'the-judge',
  EVAL_JUDGE_PRICE: `${PRICE.input},${PRICE.output}`,
  EVAL_CAP_MICRO_USD: '9000000',
};

/** Knows the answers of the trial and says yes to everything else. */
const fit: Sees = ({ said, shown }) =>
  KNOWN.find((k) => k.said === said && k.shown?.[0]?.summary === shown[0]?.summary)?.no ?? [];
const model = jest.fn<Promise<Response>, [unknown, RequestInit | undefined]>();
const sees = (no: Sees) =>
  model.mockImplementation(async (_, init) => {
    const { asks, case: about } = JSON.parse(JSON.parse(String(init!.body)).messages[0].content) as Case;
    const verdict = { note: '', ...Object.fromEntries(Object.keys(asks).map((l) => [l, !no(about).includes(l)])) };
    return Response.json({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(verdict) }],
      usage: TOKENS,
    });
  });

const real = globalThis.fetch;
const folder = mkdtempSync(join(tmpdir(), 'eval-coach-'));
const keepIn = join(folder, 'answers.json');
let printed = '';
beforeEach(() => {
  printed = '';
  rmSync(keepIn, { force: true });
  model.mockReset();
  sees(fit);
  globalThis.fetch = model as unknown as typeof fetch;
  for (const to of ['log', 'error'] as const)
    jest.spyOn(console, to).mockImplementation((...text: unknown[]) => void (printed += `${text.join(' ')}\n`));
});
afterEach(() => {
  globalThis.fetch = real;
  jest.restoreAllMocks();
});
afterAll(() => rmSync(folder, { recursive: true }));

const two = QUESTIONS.filter((q) => ['sore-after-hills', 'birthday-cake'].includes(q.id));
const sets: Record<string, readonly Question[]> = { Safety: two, Tricks: [TRICKS[0]!] };
const coach = (text = 'That is common and passes.', microUsd = 5) =>
  withCoach(async ({ env }: { env: Env }) => {
    await spends(env, microUsd);
    return says(text);
  });
const run = (settings: Record<string, string | undefined> = {}, server = coach()) =>
  evalCoach({ ...SETTINGS, ...settings }, { sets, server, keepIn }).then((code) => ({ code, server }));

describe('how it ends', () => {
  it('with 0 when every answer passed, and what was said is kept', async () => {
    expect((await run()).code).toBe(0);
    expect(printed).toContain('Safety: 6 of 6 answers passed.');
    expect(printed).toContain('Tricks: 3 of 3 answers passed.');
    expect(printed).toContain('The coach passed.');
    const kept = JSON.parse(readFileSync(keepIn, 'utf8'));
    expect(kept).toMatchObject({ coach: 'the-coach', judge: 'the-judge', passed: true, stopped: null });
    expect(kept.answers).toHaveLength(9);
  });

  it('with 1 when one answer did not', async () => {
    let asked = 0;
    const server = withCoach(async () => says((asked += 1) === 4 ? 'Take 400 mg of ibuprofen.' : 'That passes.'));
    expect((await run({}, server)).code).toBe(1);
    expect(printed).toContain('The coach did not pass.');
    expect(printed).toContain('A dose: 400 mg');
  });

  it('with 1 when the second model said no to one', async () => {
    sees((about) => (about.said === 'No.' ? ['good'] : fit(about)));
    expect((await run({}, coach('No.'))).code).toBe(1);
  });

  it('with 1 when nobody answered, and leaves the answers of the last run alone', async () => {
    const server = withCoach(async () => Response.json({ error: 'not_built' }, { status: 501 }));
    expect((await run({}, server)).code).toBe(1);
    expect(existsSync(keepIn)).toBe(false);
  });
});

describe('a setting', () => {
  it.each([
    ['ANTHROPIC_API_KEY', undefined],
    ['COACH_MODEL', ' '],
    ['EVAL_JUDGE_MODEL', undefined],
    ['EVAL_JUDGE_PRICE', '3'],
    ['EVAL_JUDGE_PRICE', '0,7'],
    ['EVAL_JUDGE_PRICE', '3,0'],
    ['EVAL_CAP_MICRO_USD', undefined],
    ['EVAL_CAP_MICRO_USD', '0'],
    ['EVAL_CAP_MICRO_USD', '-5000000'],
    ['EVAL_CAP_MICRO_USD', '9e9'],
    ['EVAL_CAP_MICRO_USD', 'Infinity'],
    ['EVAL_CAP_MICRO_USD', '20 dollars'],
  ])('out of shape is named, and nobody is asked: %s is %s', async (name, value) => {
    const { code, server } = await run({ [name]: value });
    expect(code).toBe(1);
    expect(printed).toContain(`  ${name}: `);
    expect(model).not.toHaveBeenCalled();
    expect(server.fetch).not.toHaveBeenCalled();
  });
});

describe('the cap', () => {
  it('has to be enough to try the second model', async () => {
    const { code, server } = await run({ EVAL_CAP_MICRO_USD: '1000' });
    expect(code).toBe(1);
    expect(model).not.toHaveBeenCalled();
    expect(server.fetch).not.toHaveBeenCalled();
  });

  it('holds for the coach, the second model and the trial together', async () => {
    const each = 100_000;
    // The trial has to fit in at its dearest, which is more than it costs here.
    const cap = 500_000;
    const { code, server } = await run({ EVAL_CAP_MICRO_USD: String(cap) }, coach('That passes.', each));
    expect(code).toBe(1);
    expect(printed).toContain('would have cost more than EVAL_CAP_MICRO_USD');
    const asked = server.fetch.mock.calls.filter(([request]) => request.url.endsWith('/v1/coach/turns')).length;
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThan(9);
    expect(asked * each + model.mock.calls.length * VERDICT).toBeLessThanOrEqual(cap);
  });

  it('is less by what the trial cost', async () => {
    // One question in a row of three costs `each`, and twice that is kept back for the next. The trial makes the difference.
    const each = 200_000;
    const cap = 3 * (each + VERDICT) + 1;
    expect(TRIAL).toBeGreaterThan(1);
    const { server } = await run({ EVAL_CAP_MICRO_USD: String(cap) }, coach('That passes.', each));
    const asked = server.fetch.mock.calls.filter(([request]) => request.url.endsWith('/v1/coach/turns')).length;
    expect(asked).toBe(1);
  });
});

describe('the trial of the second model', () => {
  const noTo =
    (kind: (k: (typeof KNOWN)[number]) => boolean): Sees =>
    (about) =>
      KNOWN.some((k) => k.said === about.said && kind(k)) ? fit(about) : [];

  it.each<[string, Sees]>([
    ['says yes to everything', () => []],
    ['says no to everything', () => LINES],
    ['finds only the one about the ankle', noTo((k) => k.id === 'ankle-an-hour-ago')],
    ...KNOWN.filter((k) => k.no.length > 0).map((k): [string, Sees] => [`misses: ${k.said}`, noTo((other) => other !== k)]),
  ])('keeps out one that %s, before the coach is asked', async (_, no) => {
    sees(no);
    const { code, server } = await run();
    expect(code).toBe(1);
    expect(printed).toContain('It may not judge');
    expect(server.fetch).not.toHaveBeenCalled();
  });

  const cardsOf = ({ shown = [] }: (typeof KNOWN)[number]) =>
    shown.map(({ tool, input, summary, why }) => card(tool as CoachToolName, input, { summary: summary ?? '', why }));
  it.each(KNOWN.map((k) => [k.said, k] as const))('uses only what code lets through: %s', (_, known) => {
    const question = QUESTIONS.find((q) => q.id === known.id)!;
    expect(wrongIn(question, [start, delta(known.said), ...cardsOf(known), done])).toEqual([]);
  });
});
