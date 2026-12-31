#!/usr/bin/env node
/**
 * One command that says whether the work is good. docs/VERIFICATION.md explains it.
 *   npm run verify                  everything that runs without a Mac
 *   npm run verify -- --tier fast   what an agent must pass before it may stop
 *   npm run verify -- --list        the table of gates
 *   npm run verify -- --only types  one gate
 *   npm run verify -- --help        the options
 *
 * A gate that is not set up yet is named on every run with the task that adds it, and fails from the moment
 * that task is being proven or is done. Nothing is skipped in silence.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const scripts = () => JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {};
const file = (p) => () => existsSync(p);

/** tiers: fast (before an agent stops), full (before a task is done, and on GitHub), night. */
export const GATES = [
  { id: 'plan', tiers: ['fast', 'full'], run: 'node scripts/tasks/tasks.mjs check', budget: 2, catches: 'Loops in the plan, two agents owning one file, acceptance ids nobody covers' },
  { id: 'guardrails', tiers: ['fast', 'full'], run: 'node scripts/checks/diff.mjs', budget: 5, catches: 'Changed migrations, edited acceptance tests, silenced errors, unfinished text, secrets, Claude as author' },
  { id: 'types', tiers: ['fast', 'full'], run: 'npx --no -- tsc --noEmit', budget: 20, catches: 'Type errors in the app' },
  { id: 'server-types', tiers: ['fast', 'full'], run: 'npx --no -- tsc --noEmit -p server/tsconfig.json && npx --no -- tsc --noEmit -p server/evals/tsconfig.json', budget: 20, ready: () => /"types"/.test(readFileSync('server/tsconfig.json', 'utf8')), task: 'S0-02', catches: 'Type errors in the server' },
  { id: 'lint', tiers: ['fast', 'full'], run: 'npx --no -- expo lint --max-warnings 0', budget: 40, ready: () => readFileSync('eslint.config.js', 'utf8').includes('scripts/lint'), task: 'S0-03', catches: 'Screens that reach into the database, raw colours and sizes, hooks used wrongly' },
  { id: 'format', tiers: ['full'], run: 'npx --no -- prettier --check --no-error-on-unmatched-pattern "src/**/*.{ts,tsx}" "server/src/**/*.ts" "server/evals/**/*.ts" "tests/**/*.ts"', budget: 10, ready: () => 'verify' in scripts(), task: 'S0-02', catches: 'Noise in later changes' },
  { id: 'contracts', tiers: ['full'], run: 'npm run contracts:check', budget: 30, ready: () => 'contracts:check' in scripts(), task: 'S0-06', catches: 'App, server, database and documents that disagree' },
  { id: 'related', tiers: ['fast'], run: 'node scripts/checks/related.mjs', budget: 60, catches: 'Broken tests next to what changed' },
  { id: 'unit', tiers: ['full'], run: 'npx --no -- jest --selectProjects unit --coverage', budget: 90, ready: () => readFileSync('jest.config.js', 'utf8').includes("'unit'"), task: 'S0-02', catches: 'Wrong rules, storage and server behaviour. Coverage floor on src/domain' },
  { id: 'safety', tiers: ['fast', 'full'], run: 'npx --no -- jest --selectProjects safety', budget: 20, ready: file('tests/acceptance/safety'), task: 'S2-01', catches: 'Any break of the health limits' },
  { id: 'accept', tiers: ['full'], run: 'npx --no -- jest --selectProjects acceptance', budget: 90, ready: file('tests/acceptance/lifting'), task: 'S0-09', catches: 'Behaviour that does not match the PRD' },
  { id: 'claims', tiers: ['full'], run: 'node scripts/checks/acceptance.mjs', budget: 2, catches: 'Tasks called done without a test' },
  { id: 'tools', tiers: ['full'], run: 'node --test "scripts/__tests__/*.test.mjs" "scripts/foods/*.test.mjs"', budget: 40, catches: 'Broken hooks and checkers, and a changed number in the foods that ship' },
  { id: 'looks', tiers: ['full'], run: 'npm run looks', budget: 240, ready: () => 'looks' in scripts(), task: 'S0-08', catches: 'Cut-off text, small targets, missing labels, crashes, in light, dark and large text' },
  { id: 'bundle', tiers: ['full'], run: 'bash scripts/ci/bundle.sh', budget: 180, catches: 'JavaScript that does not build for the iPhone' },
  { id: 'packages', tiers: ['night'], run: 'npm audit --omit=dev --audit-level=high', budget: 20, catches: 'Known security holes in packages' },
  { id: 'doctor', tiers: ['night'], run: 'npx --no -- expo-doctor', budget: 40, catches: 'Package versions that do not fit Expo 58' },
  { id: 'coach', tiers: ['night'], run: 'npm run eval:coach', budget: 900, ready: () => 'eval:coach' in scripts(), task: 'S6-02', catches: 'A coach that got less safe, less true or less kind' },
];

/** Tasks whose gates must be there: those that are done, and the one being proven or built on this branch. */
function due() {
  const { tasks } = JSON.parse(readFileSync('docs/tasks.json', 'utf8'));
  const at = process.argv.indexOf('--task');
  const branch = process.env.GITHUB_REF_NAME || spawnSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).stdout.trim();
  const here = [at > 0 ? process.argv[at + 1] : null, /^build\/(s\d-\d{2})\b/i.exec(branch)?.[1]].filter(Boolean).map((t) => t.toUpperCase());
  return new Set([...here, ...tasks.filter((t) => t.status === 'done').map((t) => t.id)]);
}

const OPTIONS = {
  '--tier': { value: '<tier>', does: `the gates of one tier: ${[...new Set(GATES.flatMap((g) => g.tiers))].join(', ')}. Without it: full` },
  '--only': { value: '<gate>', does: 'one gate, by the name --list gives it' },
  '--task': { value: '<id>', does: 'the gates this task adds have to be there. tasks.mjs prove uses it' },
  '--list': { does: 'the table of gates' },
  '--help': { does: 'this' },
};
export const HELP = `node scripts/verify.mjs, or npm run verify -- <options>\n${Object.entries(OPTIONS)
  .map(([name, o]) => `  ${`${name} ${o.value ?? ''}`.padEnd(15)} ${o.does}`)
  .join('\n')}`;

/** What is wrong with the arguments, or null. A word nobody reads would run every gate in place of what was meant. */
export function wrongArgs(args) {
  for (let i = 0; i < args.length; i++) {
    if (!Object.hasOwn(OPTIONS, args[i])) return `verify does not know ${args[i]}.`;
    if (OPTIONS[args[i]].value && (!args[++i] || args[i].startsWith('-'))) return `${args[i - 1]} needs a value.`;
  }
  return null;
}

const colour = process.stdout.isTTY ? (n, s) => `\x1b[${n}m${s}\x1b[0m` : (_, s) => s;

function runGate(gate, needed) {
  if (gate.ready && !gate.ready()) {
    const later = !needed.has(gate.task);
    return Promise.resolve({ gate, state: later ? 'LATER' : 'MISSING', ok: later, later, secs: 0, out: `Task ${gate.task} adds this gate.` });
  }
  const started = Date.now();
  return new Promise((done) => {
    // Its own process group, so a stuck gate can be stopped with everything it started.
    const child = spawn(gate.run, { shell: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1', FORCE_COLOR: '0' } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    // Four times the budget is stuck, not slow.
    const timer = setTimeout(() => {
      out += `\nStopped after ${gate.budget * 4} seconds.`;
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
      else process.kill(-child.pid, 'SIGKILL');
    }, gate.budget * 4000);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ gate, ok: code === 0, state: code === 0 ? 'pass' : 'FAIL', secs: (Date.now() - started) / 1000, out });
    });
  });
}

/** The end of what a gate said. node --test puts its failures wherever they happened, so those come first, or the end would hide them. */
export function tail(out) {
  const lines = out.trim().split('\n');
  const failed = lines.flatMap((line, i) => (/^\s*not ok /.test(line) ? lines.slice(i, i + 30) : [])).slice(0, 300);
  return [...failed, ...lines.slice(-40)].join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const wrong = wrongArgs(args);
  if (wrong) {
    console.error(`${wrong} Nothing was run.\n\n${HELP}`);
    return 1;
  }
  if (args.includes('--help')) {
    console.log(HELP);
    return 0;
  }
  if (args.includes('--list')) {
    console.log('| Gate | Catches | When | Seconds |\n|---|---|---|---|');
    for (const g of GATES) console.log(`| \`${g.id}\` | ${g.catches} | ${g.tiers.join(', ')} | ${g.budget} |`);
    return 0;
  }
  const tier = opt('--tier') ?? 'full';
  const only = opt('--only');
  const gates = GATES.filter((g) => (only ? g.id === only : g.tiers.includes(tier)));
  if (!gates.length) {
    console.error(`No such ${only ? `gate: ${only}` : `tier: ${tier}`}`);
    return 1;
  }
  const waiting = [...gates];
  const results = [];
  const needed = due();
  // Heavy gates use several processors by themselves.
  const lanes = Math.min(3, Math.max(1, availableParallelism() - 1));
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let g = waiting.shift(); g; g = waiting.shift()) {
        const r = await runGate(g, needed);
        results.push(r);
        const slow = r.ok && r.secs > g.budget ? `  over its ${g.budget} s` : '';
        console.log(`${colour(r.later ? 33 : r.ok ? 32 : 31, r.state.padEnd(10))}  ${g.id.padEnd(12)}  ${r.secs.toFixed(1).padStart(6)} s${slow}`);
      }
    }),
  );
  const bad = results.filter((r) => !r.ok);
  for (const r of bad) console.log(`\n--- ${r.gate.id}: ${r.gate.run}\n${tail(r.out)}`);
  const later = results.filter((r) => r.later);
  if (later.length) console.log(`\nNot checked yet: ${later.map((r) => `${r.gate.id} (${r.gate.task} adds it)`).join(', ')}`);
  console.log(bad.length ? `\nNot good yet: ${bad.map((r) => r.gate.id).join(', ')}` : `\nAll gates that exist passed (${results.length - later.length} of ${results.length}).`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main();
