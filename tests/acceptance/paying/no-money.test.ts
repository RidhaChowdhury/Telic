import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * PAY-017. Prices are in App Store Connect and reach the app through the store. This repository is public, so no file in
 * it says an amount. Read is every text file git keeps, but for the list of packages, whose authors write what they like.
 */
const ROOT = join(__dirname, '../../..');
const NOT_OURS = /^(package-lock\.json|assets\/)/;
const TEXT = /\.(tsx?|m?js|json|jsonc|ya?ml|md|toml|sql|sh|swift|py|txt|csv|html|patch|example|storekit)$|(^|\/)[^.]+$/;
const inGit = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\0')
  .filter((file) => TEXT.test(file) && !NOT_OURS.test(file))
  .filter((file) => existsSync(join(ROOT, file)) && statSync(join(ROOT, file)).isFile());

const NUMBER = String.raw`\d[\d.,]*`;
const MONEY: readonly RegExp[] = [
  // A sign before or after a number. A dollar and one digit alone is a place in a pattern or a script, such as $1.
  new RegExp(String.raw`[€£¥₹]\s?${NUMBER}|${NUMBER}\s?[€£¥₹]`),
  new RegExp(String.raw`\$\s?(\d{2,}|\d+[.,]\d{1,2}\b)(?!\d*\})`),
  // A code or a word of a currency.
  new RegExp(String.raw`\b(USD|EUR|GBP|CAD|AUD|JPY)\s?${NUMBER}|\b${NUMBER}\s?(USD|EUR|GBP|CAD|AUD|JPY|dollars?|euros?|cents)\b`),
  // A number with two decimals for a month or a year.
  new RegExp(String.raw`\b\d+[.,]\d{2}\s?(/|a |an |per |each )\s?(mo|month|yr|year)\b`, 'i'),
];
/** A field for a price with a number in it, in the files that say what the plan is. */
const OF_THE_PLAN = /subscribe|entitlement|purchase|paywall|plan|\.storekit$/i;
const PRICE_FIELD = /\bprice\w*["']?\s*[:=]\s*["'`]?[$€£]?\d/i;
/** A test that gives a setting of the trial run of the coach a wrong value on purpose. That is no price, and not of the plan. */
const WRONG_SETTING = (file: string, line: string) => /^server\/evals\/.*__tests__\//.test(file) && /\bEVAL_[A-Z_]+\b/.test(line);

const amountsIn = (text: string, file = '') =>
  text
    .split('\n')
    .flatMap((line, n) =>
      !WRONG_SETTING(file, line) &&
      (MONEY.some((money) => money.test(line)) || (OF_THE_PLAN.test(file) && PRICE_FIELD.test(line)))
        ? [`${file}:${n + 1}`]
        : [],
    );

describe('amounts of money', () => {
  it('[PAY-017] are in no file of this repository', () => {
    expect(inGit.length).toBeGreaterThan(400);
    // Only where it stands. The amount itself must not reach a log that anybody can read.
    expect(inGit.flatMap((file) => amountsIn(readFileSync(join(ROOT, file), 'utf8'), file))).toEqual([]);
  });

  it('[PAY-017] would be found: this search knows how people write them', () => {
    const [n, cents] = ['12', '34'];
    const written = [
      `$${n}`,
      `$1.${cents}`,
      `€${n}`,
      `${n} €`,
      `USD ${n}`,
      `${n} dollars`,
      `${n}.${cents} a month`,
      `${n},${cents}/yr`,
    ];
    expect(written.filter((line) => amountsIn(line).length === 0)).toEqual([]);
    expect(amountsIn(`price: ${n}`, 'src/data/purchases.ts')).toHaveLength(1);
  });

  it('[PAY-017] are not confused with code: places in a pattern, templates and arguments', () => {
    for (const line of ["text.replace(/a/, '$1self')", 'echo "$1" "$2"', '`${n}`', 'WHERE id = ?2', '30 lb a week'])
      expect(amountsIn(line)).toEqual([]);
  });
});

describe('a test of a setting that is no price', () => {
  const line = `['EVAL_CAP_MICRO_USD', '${12} dollars'],`;

  it('[PAY-017] a wrong value for a setting of the trial run of the coach is not an amount', () => {
    expect(amountsIn(line, 'server/evals/coach/__tests__/command.test.ts')).toEqual([]);
  });

  it('[PAY-017] the same words anywhere else are, and so is any other line of that test', () => {
    expect(amountsIn(line, 'server/evals/coach/command.ts')).toHaveLength(1);
    expect(amountsIn(line, 'docs/ENV_SETUP.md')).toHaveLength(1);
    expect(amountsIn(`says('${12} dollars')`, 'server/evals/coach/__tests__/command.test.ts')).toHaveLength(1);
  });
});

describe('the files that sell the plan', () => {
  it('[PAY-017] are there, and are read by this search', () => {
    for (const file of ['src/data/purchases.ts', 'src/state/entitlement.ts', 'src/app/subscribe.tsx'])
      expect(inGit).toContain(file);
  });
});
