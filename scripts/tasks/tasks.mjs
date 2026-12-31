#!/usr/bin/env node
/**
 * docs/tasks.json from the command line.
 *   check [--allow-pending]   cycles, shared files, acceptance ids nobody covers, plan table up to date
 *   next                      what can start now
 *   show S3-02                one task
 *   start S3-02               put this worktree on a task (the hooks then hold it to that task's files)
 *   prove S3-02               run the acceptance tests of one task, then every check
 *   stop                      take this worktree off its task
 *   set S3-02 done            change its state (lead session only)
 *   render                    write the table into docs/IMPLEMENTATION_PLAN.md
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { rootOf, taskFile } from '../../.claude/hooks/context.mjs';
import { checkPlan, ready, releases, render, settled } from './lib.mjs';

const root = rootOf(process.cwd());
const at = (p) => `${root}/${p}`;
const plan = JSON.parse(readFileSync(at('docs/tasks.json'), 'utf8'));
const [cmd = 'check', id, value] = process.argv.slice(2);
const fail = (m) => {
  console.error(m);
  process.exit(1);
};
const find = () => plan.tasks.find((t) => t.id === id?.toUpperCase()) ?? fail(`There is no task ${id ?? ''}.`);
const ACCEPT = at('docs/acceptance.json');
const PLAN = at('docs/IMPLEMENTATION_PLAN.md');
const MARKS = /(<!-- tasks:start -->\n)[\s\S]*?(<!-- tasks:end -->)/;
const withTable = (text) => text.replace(MARKS, (_, a, b) => `${a}\n${render(plan.tasks, plan.steps)}\n${b}`);

if (cmd === 'check') {
  const allowPending = process.argv.includes('--allow-pending');
  const { errors, warnings } = checkPlan(plan, {
    schema: JSON.parse(readFileSync(at('docs/tasks.schema.json'), 'utf8')),
    prd: existsSync(ACCEPT) ? releases(JSON.parse(readFileSync(ACCEPT, 'utf8'))) : null,
    allowPending,
  });
  const text = readFileSync(PLAN, 'utf8');
  if (!MARKS.test(text)) errors.push('IMPLEMENTATION_PLAN.md has no place for the task table.');
  else if (withTable(text) !== text) errors.push('The table in IMPLEMENTATION_PLAN.md is out of date. Run: node scripts/tasks/tasks.mjs render');
  for (const w of warnings) console.log(`note: ${w}`);
  if (errors.length) fail(errors.join('\n'));
  const count = (s) => plan.tasks.filter((t) => t.status === s).length;
  console.log(`${plan.tasks.length} tasks: ${count('done')} done, ${count('passed')} waiting to land, ${count('doing')} under way, ${count('blocked')} blocked.`);
} else if (cmd === 'next') {
  const list = ready(plan.tasks).filter((t) => t.release === 'R1');
  for (const t of list) console.log(`${t.id}  ${t.model.padEnd(6)}  ${t.title}${t.owner ? '  [owner present]' : ''}${t.needs?.length ? `  [needs ${t.needs.join(', ')}]` : ''}`);
  if (!list.length) console.log('Nothing can start now.');
} else if (cmd === 'show') console.log(JSON.stringify(find(), null, 2));
else if (cmd === 'start') {
  const t = find();
  const on = t.deps.map((d) => plan.tasks.find((x) => x.id === d) ?? { id: d });
  const open = on.filter((x) => !settled(x)).map((x) => x.id);
  if (open.length) fail(`${t.id} waits for ${open.join(', ')}.`);
  if (['done', 'passed', 'blocked', 'later'].includes(t.status)) fail(`${t.id} is ${t.status}.`);
  writeFileSync(taskFile(root), `${t.id}\n`);
  const first = on.filter((x) => x.status === 'passed').map((x) => x.id);
  if (first.length) console.log(`Not landed yet, so merge their branches first: ${first.join(', ')}`);
  console.log(`This worktree is on ${t.id}. Its files, and others only when no task under way has them:\n  ${t.files.join('\n  ')}\nProof: ${t.verify}`);
} else if (cmd === 'prove') {
  const t = find();
  const kind = new Map(JSON.parse(readFileSync(ACCEPT, 'utf8')).criteria.map((c) => [c.id, c.check]));
  const jest = t.accept.filter((a) => ['unit', 'contract'].includes(kind.get(a)));
  const other = t.accept.filter((a) => !jest.includes(a));
  if (other.length) console.log(`Proven another way: ${other.map((a) => `${a} (${kind.get(a)})`).join(', ')}`);
  const run = (...a) => spawnSync(a[0], a.slice(1), { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
  if (jest.length && !run('npx', '--no', '--', 'jest', '--selectProjects', 'acceptance', 'safety', '-t', `\\[(${jest.join('|')})\\]`)) fail(`${t.id}: its acceptance tests do not pass.`);
  if (!run('node', 'scripts/verify.mjs', '--task', t.id)) process.exit(1);
} else if (cmd === 'stop') rmSync(taskFile(root), { force: true });
else if (cmd === 'set') {
  const t = find();
  if (!['todo', 'doing', 'passed', 'done', 'blocked', 'later'].includes(value)) fail('State is todo, doing, passed, done, blocked or later.');
  t.status = value;
  writeFileSync(at('docs/tasks.json'), `${JSON.stringify(plan, null, 2)}\n`);
  writeFileSync(PLAN, withTable(readFileSync(PLAN, 'utf8')));
  console.log(`${t.id} is ${value}.`);
} else if (cmd === 'render') writeFileSync(PLAN, withTable(readFileSync(PLAN, 'utf8')));
else fail(`Unknown command ${cmd}.`);
