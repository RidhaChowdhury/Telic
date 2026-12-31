/**
 * Makes the food lists from USDA's files. The same files always give the same bytes.
 *
 *   node scripts/foods/build.mjs plain                        assets/foods/plain.json, the foods that ship in the app
 *   node scripts/foods/build.mjs packaged [--most 10000]      SQL for the server's table foods, in parts
 *
 *   --from <folder>   where USDA's files are, or go when they are not there yet. dist/usda if not given
 *   --out <folder>    where the SQL goes. dist/foods if not given
 *   --most <n>        only the n most usual packaged foods, for the test server
 *
 * Load the parts in order: npx wrangler d1 execute <database> --remote --file <part>. That writes to a server database,
 * so it is the owner's to run (docs/GUARDRAILS.md).
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { format, resolveConfig } from 'prettier';

import { readLabels } from './labels.mjs';
import { packagedList, sqlForOld, sqlOf } from './packaged.mjs';
import { checksOf, plainFile, plainList, readPlain } from './plain.mjs';
import { RELEASE, source } from './sources.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** As the formatter would leave it, which checks this folder. */
const tidyJson = async (value) => format(JSON.stringify(value), { ...(await resolveConfig(root + 'x.json')), parser: 'json' });
const ROWS_IN_A_PART = 25_000;
const PART = /^foods-\d+(-old)?\.sql$/;

/** The packaged foods are too many to commit, so they only go where git does not look. */
export function mustBeIgnored(folder) {
  if (relative(root, folder).startsWith('..')) return;
  try {
    execFileSync('git', ['check-ignore', '-q', join(folder, 'foods-001.sql')], { cwd: root });
  } catch {
    throw new Error(`${folder} is in the repository and git does not ignore it. Give a folder outside it, or in dist/.`);
  }
}

/** Writes the parts and says their names. Parts of an earlier run go first. */
export function writeParts(folder, foods, day) {
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) if (PART.test(name)) rmSync(join(folder, name));
  const names = [];
  const write = (text, end = '') => {
    names.push(`foods-${String(names.length + 1).padStart(3, '0')}${end}.sql`);
    writeFileSync(join(folder, names.at(-1)), text);
  };
  for (let i = 0; i < foods.length; i += ROWS_IN_A_PART) write(sqlOf(foods.slice(i, i + ROWS_IN_A_PART), day));
  write(sqlForOld(day), '-old');
  return names;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { from: { type: 'string' }, out: { type: 'string' }, most: { type: 'string' } },
  });
  const [what] = positionals;
  const from = resolve(values.from ?? join(root, 'dist/usda'));
  if (what === 'plain') {
    const foods = plainList(
      await readPlain({
        survey: await source(from, 'survey'),
        legacy: await source(from, 'legacy'),
        foundation: await source(from, 'foundation'),
      }),
    );
    const file = join(root, 'assets/foods/plain.json');
    const text = plainFile(foods, RELEASE);
    writeFileSync(file, text);
    writeFileSync(join(root, 'scripts/foods/plain-checks.json'), await tidyJson(checksOf(foods)));
    console.log(`${foods.length} plain foods, ${Math.round(Buffer.byteLength(text) / 1024)} KB, in ${relative(root, file)}`);
  } else if (what === 'packaged') {
    const most = values.most === undefined ? Infinity : Number(values.most);
    if (!(most > 0)) throw new Error(`--most needs a number of foods, not ${values.most}`);
    const out = resolve(values.out ?? join(root, 'dist/foods'));
    mustBeIgnored(out);
    const foods = packagedList(await readLabels(await source(from, 'branded')), RELEASE, most);
    const names = writeParts(out, foods, RELEASE);
    console.log(`${foods.length} packaged foods in ${names.length} parts in ${out}`);
  } else throw new Error('Say what to make: plain or packaged.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
