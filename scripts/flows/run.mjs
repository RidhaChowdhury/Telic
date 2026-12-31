#!/usr/bin/env node
/**
 * Plays the Maestro flows of .maestro/ on the web build. See README.md beside this.
 *   npm run flows                      every flow
 *   npm run flows -- --only wk3        flows whose name starts with this, after the ones they need
 *   npm run flows -- --workers 2       how many browsers at once
 *   npm run flows -- --list            what there is, and what only an iPhone can run
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { readIphoneOnly } from './iphone-only.mjs';
import { load } from './load.mjs';
import { longestFirst, size } from './order.mjs';
import { play } from './play.mjs';
import { build, serve } from './site.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FLOWS = '.maestro';
const OUT = 'screens/flows';
const SITE = 'dist/flows';
/** Where `npm run looks` puts the same web build. */
const LOOKS_SITE = 'dist/looks';
/** The setup of a web phone after smoke.yml's onboarding, which every other flow finds done. */
const PRELUDE = join(HERE, 'prelude.yml');
/** Shell scripts beside a flow whose check only an iPhone can make. The flow is played, and each is named as left out. */
const LEFT_TO_IPHONE = new Map([
  // The build here has no server address, so the app never tries to send, whatever its code does.
  ['smoke.after.sh', 'the check that the app never called the server without a yes. This build has no server to call'],
]);

const stop = (m) => {
  console.error(m);
  process.exit(1);
};
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? (args[args.indexOf(name) + 1] ?? stop(`${name} needs a value`)) : null);
const known = ['--only', '--workers', '--list'];
for (const a of args.filter((a) => a.startsWith('--')))
  if (!known.includes(a)) stop(`No option ${a}. There are ${known.join(', ')}.`);

let left;
try {
  left = readIphoneOnly() ?? { flows: [], steps: [] };
} catch (error) {
  stop(error.message);
}
const iphoneOnly = Object.fromEntries(left.flows.map((e) => [e.flow, e.reason]));
/** For a step file, or for the one step of it that scrolls to those words. */
const skip = (file, words) => {
  const at = relative(resolve(FLOWS), file).replace(/\\/g, '/');
  return left.steps.find((e) => e.file === at && e.looksFor === words)?.reason ?? null;
};
const stepName = (e) => (e.looksFor === undefined ? e.file : `${e.file} > ${e.looksFor}`);

const all = readdirSync(FLOWS, { recursive: true })
  .map((f) => String(f).replace(/\\/g, '/'))
  .filter((f) => /\.ya?ml$/.test(f) && !/(^|\/)sub\//.test(f) && !/^config\.ya?ml$/.test(f));
const misnamed = all.filter((f) => f.endsWith('.yaml'));
if (misnamed.length) stop(`A flow ends in .yml, or nothing plays it: ${misnamed.map((f) => `${FLOWS}/${f}`).join(', ')}`);
const names = all.map((f) => f.slice(0, -4)).sort();

/** On the walk the flows of a part run in a row on one phone, so a flow starts with what the earlier ones left. */
const parts = JSON.parse(readFileSync(join(FLOWS, 'parts.json'), 'utf8')).parts;
const gone = parts.flatMap((p) => p.flows).filter((f) => !names.includes(f));
if (gone.length) stop(`${FLOWS}/parts.json names what has no flow file: ${gone.join(', ')}`);
const before = (name) => {
  if (name === 'smoke' || name === 'prelude') return null;
  const part = parts.find((p) => p.flows.includes(name));
  const earlier = part?.flows.slice(0, part.flows.indexOf(name)).filter((f) => !iphoneOnly[f]) ?? [];
  return earlier.at(-1) ?? 'prelude';
};

if (args.includes('--list')) {
  for (const n of names) console.log(iphoneOnly[n] ? `iPhone  ${n}: ${iphoneOnly[n]}` : `web     ${n}`);
  for (const e of left.steps) console.log(`iPhone  step ${stepName(e)}: ${e.reason}`);
  process.exit(0);
}

const only = args.flatMap((a, i) => (a === '--only' ? [args[i + 1] ?? stop('--only needs a value')] : []));
const chosen = names.filter((n) => !only.length || only.some((o) => n.startsWith(o) || n.split('/').at(-1).startsWith(o)));
if (!chosen.length) stop(`No flow is called ${only.join(', ')}. They are: ${names.join(', ')}`);
const workers = Number(option('--workers') ?? Math.min(4, availableParallelism()));
if (!(workers >= 1)) stop('--workers needs a number');

const wanted = chosen.filter((n) => !iphoneOnly[n]);
// Nothing played must not read as a pass.
if (!wanted.length)
  stop(`Nothing was played. Only an iPhone can run:\n${chosen.map((n) => `  ${n}: ${iphoneOnly[n]}`).join('\n')}`);
const jobs = new Set();
const add = (n) => {
  if (!n || jobs.has(n)) return;
  add(before(n));
  jobs.add(n);
};
wanted.forEach(add);

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain') !== '';
const started = Date.now();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const site = build(SITE, [LOOKS_SITE]);
const built = Date.now();
const server = await serve(site);
const origin = `http://127.0.0.1:${server.address().port}`;
// Playwright throws this out of its own loop when a browser dies with a request held. The flow that held it fails
// by itself, and is then played again. Everything else still ends the run.
process.on('uncaughtException', (error) => {
  if (!/Invalid InterceptionId/.test(error.message)) throw error;
});

// Never the Chrome of the machine: it calls Google by itself, which is refused here, and a swipe from the edge leaves the page.
const launch = () => chromium.launch();
let browser = await launch();

const flowFile = (name) => (name === 'prelude' ? PRELUDE : join(FLOWS, `${name}.yml`));
const shellScripts = (name) => {
  if (name === 'prelude') return [];
  return ['before', 'after'].filter((when) => existsSync(join(FLOWS, `${name}.${when}.sh`)));
};

async function run(name, from = {}) {
  const began = Date.now();
  const left = shellScripts(name).filter((when) => LEFT_TO_IPHONE.has(`${name}.${when}.sh`));
  const scripts = shellScripts(name).filter((when) => !left.includes(when));
  const result = await play({
    browser,
    origin,
    state: from.state,
    settings: from.settings,
    skip,
    file: flowFile(name),
    dir: join(OUT, name.replace(/\//g, '-')),
    scripts: Object.fromEntries(scripts.map((when) => [when, join(FLOWS, `${name}.${when}.sh`)])),
  });
  for (const when of left) result.skipped.push(`${name}.${when}.sh: ${LEFT_TO_IPHONE.get(`${name}.${when}.sh`)}`);
  return { name, seconds: Math.round((Date.now() - began) / 100) / 10, ...result };
}

/** A browser the machine ended, for want of memory, says nothing about the app. Such a flow is played once more. */
async function playTwice(name, from) {
  const first = await run(name, from);
  if (first.ok || !/Target crashed|Page crashed|has been closed|browser.*disconnected/i.test(first.failure.reason)) return first;
  console.log(`      the browser crashed during ${name}. Playing it once more.`);
  if (!browser.isConnected()) browser = await launch();
  return { ...(await run(name, from)), crashedOnce: true };
}

const done = new Map();
const results = [];
/** A flow that cannot be read fails when its turn comes, and says why there. */
const length = (name) => {
  try {
    return size(load(flowFile(name), skip));
  } catch {
    return 0;
  }
};
const waiting = longestFirst([...jobs], before, length);
const running = new Set();
const line = (r) => {
  const extra = wanted.includes(r.name) ? '' : ' (only to set up)';
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.seconds.toFixed(1).padStart(6)} s  ${r.name}${extra}`);
  if (r.failure) {
    console.log(`        ${r.failure.where}  ${r.failure.reason}`);
    if (r.failure.picture) console.log(`        ${r.failure.picture}`);
  }
  for (const s of new Set(r.skipped)) console.log(`        skipped, iPhone only: ${s}`);
};
while (waiting.length || running.size) {
  for (let i = 0; i < waiting.length && running.size < workers; i++) {
    const name = waiting[i];
    const need = before(name);
    if (need && !done.has(need)) continue;
    waiting.splice(i--, 1);
    const job = playTwice(name, done.get(need)).then((r) => {
      running.delete(job);
      done.set(name, { state: r.state, settings: r.settings });
      delete r.state;
      delete r.settings;
      results.push(r);
      line(r);
    });
    running.add(job);
  }
  await Promise.race(running);
}
await browser.close();
server.close();

const onlyPhone = chosen.filter((n) => iphoneOnly[n]);
for (const n of onlyPhone) console.log(`iPhone           ${n}: ${iphoneOnly[n]}`);
const failed = results.filter((r) => !r.ok);
const seconds = Math.round((Date.now() - started) / 1000);
writeFileSync(
  join(OUT, 'result.json'),
  `${JSON.stringify({ commit, dirty, workers, seconds, buildSeconds: Math.round((built - started) / 1000), flows: results, iphoneOnly: onlyPhone }, null, 2)}\n`,
);
console.log(
  `${results.length - failed.length} passed, ${failed.length} failed, ${onlyPhone.length} only an iPhone can run. ` +
    `${seconds} s with ${workers} workers, on ${commit.slice(0, 7)}${dirty ? ' with changes' : ''}. ${OUT}/result.json`,
);
process.exit(failed.length ? 1 : 0);
