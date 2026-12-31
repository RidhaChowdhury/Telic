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

import { phone } from './app.mjs';
import { player } from './engine.mjs';
import { load } from './load.mjs';
import { describe } from './match.mjs';
import { build, serve } from './site.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FLOWS = '.maestro';
const OUT = 'screens/flows';
const SITE = 'dist/flows';
/** The setup of a web phone after smoke.yml's onboarding, which every other flow finds done. */
const PRELUDE = join(HERE, 'prelude.yml');
/** Shell scripts beside a flow that the web run does in another way. */
const COVERED = new Set([
  // It checks that nothing was sent. Here every request that leaves the machine fails the flow.
  'smoke.after.sh',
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

const iphoneOnly = JSON.parse(readFileSync(join(HERE, 'iphone-only.json'), 'utf8'));
/** "a.yml" is a whole flow or step file. "a.yml > words" is the one step of it that scrolls to those words. */
const skip = (file, words) => {
  const at = relative(resolve(FLOWS), file).replace(/\\/g, '/');
  return iphoneOnly[words === undefined ? at : `${at} > ${words}`] ?? null;
};

const names = readdirSync(FLOWS, { recursive: true })
  .map((f) => String(f).replace(/\\/g, '/'))
  .filter((f) => f.endsWith('.yml') && !/(^|\/)sub\//.test(f) && f !== 'config.yaml')
  .map((f) => f.slice(0, -4))
  .sort();
const stale = Object.keys(iphoneOnly).filter((k) => {
  const [file, words] = k.split(' > ');
  return !existsSync(join(FLOWS, file)) || (words && !readFileSync(join(FLOWS, file), 'utf8').includes(words));
});
if (stale.length) stop(`scripts/flows/iphone-only.json names what is not there: ${stale.join(', ')}`);

/** On the walk the flows of a part run in a row on one phone, so a flow starts with what the earlier ones left. */
const parts = JSON.parse(readFileSync(join(FLOWS, 'parts.json'), 'utf8')).parts;
const before = (name) => {
  if (name === 'smoke' || name === 'prelude') return null;
  const part = parts.find((p) => p.flows.includes(name));
  const earlier = part?.flows.slice(0, part.flows.indexOf(name)).filter((f) => !iphoneOnly[`${f}.yml`]) ?? [];
  return earlier.at(-1) ?? 'prelude';
};

if (args.includes('--list')) {
  for (const n of names) console.log(iphoneOnly[`${n}.yml`] ? `iPhone  ${n}: ${iphoneOnly[`${n}.yml`]}` : `web     ${n}`);
  for (const [k, why] of Object.entries(iphoneOnly)) if (/(^|\/)sub\/| > /.test(k)) console.log(`iPhone  step ${k}: ${why}`);
  process.exit(0);
}

const only = args.flatMap((a, i) => (a === '--only' ? [args[i + 1] ?? stop('--only needs a value')] : []));
const chosen = names.filter((n) => !only.length || only.some((o) => n.startsWith(o) || n.split('/').at(-1).startsWith(o)));
if (!chosen.length) stop(`No flow is called ${only.join(', ')}. They are: ${names.join(', ')}`);
const workers = Number(option('--workers') ?? Math.min(4, availableParallelism()));
if (!(workers >= 1)) stop('--workers needs a number');

const wanted = chosen.filter((n) => !iphoneOnly[`${n}.yml`]);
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
build(SITE);
const built = Date.now();
const server = await serve(SITE);
const origin = `http://127.0.0.1:${server.address().port}`;
// Playwright throws this out of its own loop when a browser dies with a request held. The flow that held it fails
// by itself, and is then played again. Everything else still ends the run.
process.on('uncaughtException', (error) => {
  if (!/Invalid InterceptionId/.test(error.message)) throw error;
});

const launch = () =>
  chromium.launch().catch((error) => chromium.launch({ channel: 'chrome' }).catch(() => Promise.reject(error)));
let browser = await launch();

async function play(name, state) {
  const began = Date.now();
  const dir = join(OUT, name.replace(/\//g, '-'));
  const file = name === 'prelude' ? PRELUDE : join(FLOWS, `${name}.yml`);
  const log = [];
  let device = null;
  let runner = null;
  let failure = null;
  let after = state;
  try {
    for (const when of ['before', 'after']) {
      const script = `${name}.${when}.sh`;
      if (name !== 'prelude' && existsSync(join(FLOWS, script)) && !COVERED.has(script))
        throw new Error(`${script} is a shell script for the simulator, which the web run does not do`);
    }
    const flow = load(file, skip);
    device = await phone({ browser, origin, state });
    runner = player({
      app: device,
      appId: flow.appId,
      env: { HEALTH: 'optional' },
      shots: join(dir, 'shots'),
      log: (l) => log.push(l),
    });
    await runner.play(flow);
    if (device.faults.length) throw new Error(device.faults[0]);
  } catch (error) {
    mkdirSync(dir, { recursive: true });
    const where = error.at ? `${relative('.', error.at.file)}:${error.at.line}` : relative('.', file);
    failure = { where, reason: error.message, also: device?.faults ?? [] };
    const page = runner?.page();
    if (page) {
      await page
        .screenshot({ path: join(dir, 'failure.png') })
        .then(() => (failure.picture = join(dir, 'failure.png')))
        .catch(() => {});
      const nodes = await runner.look().catch(() => []);
      const seen = nodes
        .filter((n) => n.shown >= 0.1)
        .map((n) => describe({ id: n.id ?? undefined, text: n.texts[0] ?? (n.holds || undefined) }));
      writeFileSync(join(dir, 'on-screen.txt'), `${seen.join('\n')}\n`);
    }
  }
  if (device) {
    // As on the walk, the next flow gets whatever this one left, passed or not. A crashed browser left nothing.
    if (!/Target crashed|Page crashed|has been closed/i.test(failure?.reason)) after = await device.stored().catch(() => state);
    await device.end().catch(() => {});
  }
  if (failure) writeFileSync(join(dir, 'steps.log'), `${log.join('\n')}\n`);
  return {
    name,
    ok: !failure,
    seconds: Math.round((Date.now() - began) / 100) / 10,
    ...(failure && { failure }),
    skipped: runner?.skipped ?? [],
    warned: runner?.warned ?? [],
    state: after,
  };
}

/** A browser the machine ended, for want of memory, says nothing about the app. Such a flow is played once more. */
async function playTwice(name, state) {
  const first = await play(name, state);
  if (first.ok || !/Target crashed|Page crashed|has been closed|browser.*disconnected/i.test(first.failure.reason)) return first;
  console.log(`      the browser crashed during ${name}. Playing it once more.`);
  if (!browser.isConnected()) browser = await launch();
  return { ...(await play(name, state)), crashedOnce: true };
}

const done = new Map();
const results = [];
const waiting = [...jobs];
const running = new Set();
const line = (r) => {
  const extra = wanted.includes(r.name) ? '' : ' (only to set up)';
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.seconds.toFixed(1).padStart(6)} s  ${r.name}${extra}`);
  if (r.failure) {
    console.log(`        ${r.failure.where}  ${r.failure.reason}`);
    if (r.failure.picture) console.log(`        ${r.failure.picture}`);
  }
  for (const s of r.skipped) console.log(`        skipped, iPhone only: ${s}`);
};
while (waiting.length || running.size) {
  for (let i = 0; i < waiting.length && running.size < workers; i++) {
    const name = waiting[i];
    const need = before(name);
    if (need && !done.has(need)) continue;
    waiting.splice(i--, 1);
    const job = playTwice(name, done.get(need)).then((r) => {
      running.delete(job);
      done.set(name, r.state);
      delete r.state;
      results.push(r);
      line(r);
    });
    running.add(job);
  }
  await Promise.race(running);
}
await browser.close();
server.close();

const onlyPhone = chosen.filter((n) => iphoneOnly[`${n}.yml`]);
for (const n of onlyPhone) console.log(`iPhone           ${n}: ${iphoneOnly[`${n}.yml`]}`);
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
