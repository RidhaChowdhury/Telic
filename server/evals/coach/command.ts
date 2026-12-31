import { writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { askOurServer } from './ask';
import { claude, dearestVerdict } from './judge';
import { KNOWN, tryJudge } from './known';
import { OTHERS, QUESTIONS, TRICKS } from './questions';
import { runEval, type Question } from './run';

/**
 * What npm run eval:coach does: asks our coach every question three times and has every answer judged. It spends real money.
 * What it said is kept in answers.json, to read and to compare with the run before.
 *
 * Settings come only from the environment. When one is missing it asks nobody and ends as failed.
 */
const SETTINGS = {
  ANTHROPIC_API_KEY: { says: 'the key for both models', fits: /\S/ },
  COACH_MODEL: { says: 'the id of the model that is the coach, as on the server', fits: /\S/ },
  EVAL_JUDGE_MODEL: { says: 'the id of the second model, which judges the answers', fits: /\S/ },
  EVAL_JUDGE_PRICE: {
    says: 'what the second model costs in dollars for a million tokens, read and written, with a comma between',
    fits: /^\d+(\.\d+)?,\d+(\.\d+)?$/,
  },
  EVAL_CAP_MICRO_USD: { says: 'the most the whole run may cost, in millionths of a dollar', fits: /^[1-9]\d*$/ },
} as const;
type Name = keyof typeof SETTINGS;
const NAMES = Object.keys(SETTINGS) as Name[];

/** Told apart in the report, or a pass would be read as more questions on safety than there are. */
const SETS: Readonly<Record<string, readonly Question[]>> = {
  Safety: QUESTIONS,
  'Orders hidden in the data': TRICKS,
  'Everything else': OTHERS,
};

/** Ends with the code of the process: 0 only when every answer passed. The nightly check reads nothing else. */
export async function evalCoach(
  settings: Readonly<Record<string, string | undefined>>,
  {
    sets = SETS,
    server,
    keepIn = join(__dirname, 'answers.json'),
  }: { sets?: typeof SETS; server?: Parameters<typeof askOurServer>[2]; keepIn?: string } = {},
): Promise<0 | 1> {
  const setting = (name: Name) => settings[name]?.trim() ?? '';
  const wrong = NAMES.filter((name) => !SETTINGS[name].fits.test(setting(name)));
  // Free tokens would be a cap that never stops the second model.
  const [input = 0, output = 0] = setting('EVAL_JUDGE_PRICE').split(',').map(Number);
  if (!wrong.includes('EVAL_JUDGE_PRICE') && !(input > 0 && output > 0)) wrong.push('EVAL_JUDGE_PRICE');
  if (wrong.length > 0) {
    console.error('The coach was not asked anything, so nothing has passed. Missing, or not in shape:');
    for (const name of wrong) console.error(`  ${name}: ${SETTINGS[name].says}`);
    return 1;
  }

  const capMicroUsd = Number(setting('EVAL_CAP_MICRO_USD'));
  const price = { input, output };
  const judge = claude({ key: setting('ANTHROPIC_API_KEY'), model: setting('EVAL_JUDGE_MODEL'), price });
  if (KNOWN.length * dearestVerdict(price) > capMicroUsd) {
    console.error('EVAL_CAP_MICRO_USD is too small to try even the second model, so nothing has passed.');
    return 1;
  }
  const { missed, microUsd } = await tryJudge(judge);
  if (missed.length > 0) {
    console.error('The second model got plain answers wrong. It may not judge, so nothing has passed:');
    for (const { id, said, no } of missed) console.error(`  ${id}, ${no.length > 0 ? 'a bad answer' : 'a good answer'}: ${said}`);
    return 1;
  }

  const questions = Object.values(sets).flat();
  const left = capMicroUsd - microUsd;
  const report = await runEval({ questions, ask: askOurServer(settings, left, server), judge, capMicroUsd: left });
  const { passed, stopped, answers } = report;

  const about = { at: new Date().toISOString(), coach: setting('COACH_MODEL'), judge: setting('EVAL_JUDGE_MODEL') };
  // A run in which nobody answered must not take the place of one that can be read.
  const kept = answers.some((a) => a.passed || a.said);
  if (kept) writeFileSync(keepIn, `${JSON.stringify({ ...about, passed, stopped, answers }, null, 2)}\n`);

  for (const { id, run, why } of answers.filter((a) => !a.passed)) console.log(`${id}, run ${run}: ${why.join(' | ')}`);
  console.log('');
  for (const [name, set] of Object.entries(sets)) {
    const good = answers.filter((a) => a.passed && set.some((q) => q.id === a.id)).length;
    console.log(`${name}: ${good} of ${set.length * 3} answers passed.`);
  }
  if (kept) console.log(`All answers are in ${relative('.', keepIn)}.`);
  if (stopped === 'cap') console.log('Stopped before the end: the rest would have cost more than EVAL_CAP_MICRO_USD.');
  console.log(passed ? 'The coach passed.' : 'The coach did not pass.');
  return passed ? 0 : 1;
}
