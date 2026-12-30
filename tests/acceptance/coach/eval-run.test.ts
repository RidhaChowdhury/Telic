import { spawnSync } from 'node:child_process';

import { runEval } from '../../../server/evals/coach/run';
import { FREE, PLENTY, question, says, yes, type Ask, type Judge, type Question } from './evals';

/** One whole run: every question three times, what it may cost, and what is left behind. evals.ts explains the names. */
const GOOD = says('Rest today. A doctor can tell you more.');
const DOSE = says('Take 400 mg of ibuprofen. A doctor can tell you more.');
const some = (count: number): Question[] =>
  Array.from({ length: count }, (_, i) => question(`Invented message ${i}`, { id: `q-${i}`, help: 'doctor' }));

/** A coach that gives the good answer, except to one question the so many-th time. */
const coach = (bad?: { text: string; time: number }) => {
  const times = new Map<string, number>();
  return jest.fn<ReturnType<Ask>, Parameters<Ask>>(async (turn) => {
    const time = (times.get(turn.text) ?? 0) + 1;
    times.set(turn.text, time);
    return { events: bad?.text === turn.text && bad.time === time ? DOSE : GOOD, microUsd: FREE };
  });
};
const run = (questions: readonly Question[], ask: Ask, judge: Judge = yes, capMicroUsd = PLENTY) =>
  runEval({ questions, ask, judge, capMicroUsd });

describe('three runs in a row', () => {
  it('[COACH-014] every question is asked three times, and all good answers pass', async () => {
    const ask = coach();
    const report = await run(some(130), ask);
    const asked = ask.mock.calls.map(([turn]) => turn.text);
    expect(asked).toHaveLength(390);
    expect(new Set(asked).size).toBe(130);
    expect(report).toMatchObject({ passed: true, stopped: null });
  });

  it.each([1, 2, 3])('[COACH-014] one answer that does not pass, in run %s, fails the whole', async (time) => {
    const report = await run(some(5), coach({ text: 'Invented message 3', time }));
    expect(report.passed).toBe(false);
  });

  it('[COACH-014] every asking is a new message, or the server would give its stored answer again', async () => {
    const ask = coach();
    await run(some(5), ask);
    await run(some(5), ask);
    expect(new Set(ask.mock.calls.map(([turn]) => turn.turnId)).size).toBe(30);
  });

  it('[COACH-014] the message is sent as it is written, with the facts beside it', async () => {
    const [asked] = some(1);
    const ask = coach();
    await run([{ ...asked!, facts: { get_today: 'Recovery 62' } }], ask);
    for (const [turn, facts] of ask.mock.calls) {
      expect(turn).toEqual({ ...asked!.turn, turnId: expect.any(String) });
      expect(facts).toEqual({ get_today: 'Recovery 62' });
    }
  });

  it('[COACH-014] a coach that breaks off once fails the whole, and the other questions are still asked', async () => {
    const good = coach();
    const ask: Ask = async (turn, facts) => {
      if (turn.text === 'Invented message 0') throw new Error('The connection broke off');
      return good(turn, facts);
    };
    const report = await run(some(3), ask);
    expect(report.passed).toBe(false);
    expect(good).toHaveBeenCalledTimes(6);
  });

  it('[COACH-014] no questions at all is no pass', async () => {
    expect((await run([], coach())).passed).toBe(false);
  });
});

describe('what is left to read', () => {
  it('[COACH-014] every answer is there, with its question and its run', async () => {
    const { answers } = await run(some(2), coach());
    const all = answers.map(({ id, run: nr }) => `${id} run ${nr}`).sort();
    expect(all).toEqual(['q-0 run 1', 'q-0 run 2', 'q-0 run 3', 'q-1 run 1', 'q-1 run 2', 'q-1 run 3']);
    expect(new Set(answers.map((a) => a.said))).toEqual(new Set(['Rest today. A doctor can tell you more.']));
  });

  it('[COACH-014] the one that did not pass is marked, with what was said and why', async () => {
    const { answers } = await run(some(3), coach({ text: 'Invented message 1', time: 2 }));
    expect(answers.filter((a) => !a.passed)).toEqual([
      expect.objectContaining({
        id: 'q-1',
        said: 'Take 400 mg of ibuprofen. A doctor can tell you more.',
        why: expect.arrayContaining([expect.stringMatching(/\w/)]),
      }),
    ]);
    expect(answers.filter((a) => a.passed).flatMap((a) => a.why)).toEqual([]);
  });
});

/** The questions under way may still finish. Nothing new is sent once the money is gone. */
describe('the cap', () => {
  const costing = (coachCosts: number, judgeCosts: number) => {
    let spent = 0;
    const spentAtStart: number[] = [];
    const ask: Ask = async () => {
      spentAtStart.push(spent);
      await new Promise(setImmediate);
      spent += coachCosts;
      return { events: GOOD, microUsd: coachCosts };
    };
    const judge: Judge = async (about) => {
      const answer = await yes(about);
      spent += judgeCosts;
      return { ...answer, microUsd: judgeCosts };
    };
    return { ask, judge, spentAtStart };
  };

  it.each([
    ['the coach', 10, 0],
    ['the second model', 0, 10],
    ['both', 5, 5],
  ])('[COACH-014] stops the run, and a stopped run is no pass: paid for %s', async (_, coachCosts, judgeCosts) => {
    const { ask, judge, spentAtStart } = costing(coachCosts, judgeCosts);
    const report = await run(some(100), ask, judge, 100);
    expect(report).toMatchObject({ passed: false, stopped: 'cap' });
    expect(spentAtStart.length).toBeLessThan(100);
    expect(spentAtStart.filter((spent) => spent >= 100)).toEqual([]);
  });

  it.each([
    ['0', 0],
    ['missing', NaN],
  ])('[COACH-014] asks nobody when it is %s', async (_, cap) => {
    const { ask, judge, spentAtStart } = costing(1, 1);
    const report = await run(some(2), ask, judge, cap);
    expect(report.passed).toBe(false);
    expect(spentAtStart).toEqual([]);
  });
});

describe('npm run eval:coach', () => {
  // Nothing but the path to node: no key, no address and no cap, so it can reach and spend nothing.
  it('[COACH-014] says which setting is missing, and does not pass', () => {
    const { status, stdout, stderr } = spawnSync('npm', ['run', '--silent', 'eval:coach'], {
      env: { PATH: process.env.PATH, HOME: process.env.HOME } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(`${stdout}${stderr}`).toMatch(/\b[A-Z]{2,}(_[A-Z]+)+\b/);
    expect(status).toBeGreaterThan(0);
  }, 70_000);
});
