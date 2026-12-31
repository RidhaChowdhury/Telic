import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { missing, testedIds } from '../checks/acceptance.mjs';
import { matches, overlap } from '../tasks/globs.mjs';
import { checkPlan, ready, releases } from '../tasks/lib.mjs';

const schema = JSON.parse(readFileSync(new URL('../../docs/tasks.schema.json', import.meta.url), 'utf8'));
const task = (id, over = {}) => ({ id, title: `Task ${id}`, release: 'R1', lane: 'app', deps: [], files: [`src/${id}/**`], accept: ['A-1'], verify: 'npm run verify', model: 'sonnet', status: 'todo', ...over });
const plan = (...tasks) => ({ steps: [{ step: 'S1', title: 'One' }], tasks });
const prd = new Map([['A-1', 'R1']]);
const errors = (p, opts = {}) => checkPlan(p, { schema, prd, ...opts }).errors.join('\n');

test('globs', () => {
  for (const [g, p, want] of [['src/**', 'src/a/b.ts', true], ['src/*.ts', 'src/a/b.ts', false], ['**/.env', '.env', true], ['**/.env.*', 'a/.env.local', true], ['a/**/b.ts', 'a/b.ts', true], ['a.ts', 'aXts', false], ['src/app/(tabs)/*.tsx', 'src/app/(tabs)/you.tsx', true], ['src/app/lift/[[]id].tsx', 'x', false]]) assert.equal(matches(g, p), want, `${g} ${p}`);
  for (const [a, b, want] of [['src/a/**', 'src/b/**', false], ['src/**', 'src/b/c.ts', true], ['src/*/x.ts', 'src/a/*.ts', true], ['src/*.ts', 'src/a/b.ts', false], ['src/food*.ts', 'src/foods.ts', true], ['a/**/z', 'a/z', true], ['a/*b', 'a/c*', true], ['a/*b', 'a/*c', false]]) {
    assert.equal(overlap(a, b), want, `${a} ${b}`);
    assert.equal(overlap(b, a), want, `${b} ${a}`);
  }
});

test('a good plan passes', () => assert.equal(errors(plan(task('S1-01'), task('S1-02', { deps: ['S1-01'] }))), ''));

test('loops are found', () => assert.match(errors(plan(task('S1-01', { deps: ['S1-03'] }), task('S1-02', { deps: ['S1-01'] }), task('S1-03', { deps: ['S1-02'] }))), /wait for each other: .*S1-0\d -> /));

test('two tasks that can run together may not share a file', () => {
  const shared = { files: ['src/ui/kit/**'] };
  assert.match(errors(plan(task('S1-01', shared), task('S1-02', { files: ['src/ui/kit/index.tsx'] }))), /both own/);
  assert.equal(errors(plan(task('S1-01', shared), task('S1-02', { ...shared, deps: ['S1-01'] }))), '');
  const far = plan(task('S1-01', shared), task('S1-02', { deps: ['S1-01'] }), task('S1-03', { ...shared, deps: ['S1-02'] }));
  assert.equal(errors(far), '');
  assert.equal(errors(plan(task('S1-01', { ...shared, status: 'done' }), task('S1-02', shared))), '');
});

test('acceptance ids are covered, by a task that ships in time', () => {
  const more = new Map([['A-1', 'R1'], ['A-2', 'R1'], ['B-1', 'R1.1']]);
  assert.match(errors(plan(task('S1-01')), { prd: more }), /Nobody covers A-2 \(R1\)/);
  assert.match(errors(plan(task('S1-01')), { prd: more }), /Nobody covers B-1 \(R1\.1\)/);
  assert.match(errors(plan(task('S1-01', { accept: ['Z-9'] }))), /names Z-9/);
  assert.match(errors(plan(task('S1-01', { accept: [], why: 'Tooling' }), task('U1-01', { release: 'R1.1' }))), /A-1 is in R1, but only a later task/);
  assert.match(errors(plan(task('S1-01', { accept: [] }))), /does not say why/);
});

test('a task cannot wait for a later release, or be done before what it needs', () => {
  assert.match(errors(plan(task('S1-01', { deps: ['U1-01'] }), task('U1-01', { release: 'R1.1' }))), /ships later/);
  assert.match(errors(plan(task('S1-01'), task('S1-02', { deps: ['S1-01'], status: 'done' }))), /S1-01 is not done/);
  const passed = task('S1-01', { status: 'passed' });
  assert.equal(errors(plan(passed, task('S1-02', { deps: ['S1-01'], status: 'doing' }))), '');
  assert.match(errors(plan(passed, task('S1-02', { deps: ['S1-01'], status: 'done' }))), /S1-01 is not done/);
  assert.match(errors(plan(task('S1-01', { status: 'doing' }), task('S1-02', { deps: ['S1-01'], status: 'passed' }))), /has not passed/);
  assert.match(errors(plan(task('S1-01', { deps: ['S9-99'] }))), /does not exist/);
});

test('the shape is checked', () => {
  assert.match(errors(plan(task('S1-01', { model: 'gpt' }))), /not one of/);
  assert.match(errors(plan(task('S1-01', { colour: 1 }))), /not a known field/);
  assert.match(errors(plan({ id: 'S1-01' })), /title is missing/);
  assert.match(errors(plan(task('S1-01'), task('S1-01'))), /same id/);
});

test('the real plan is sound', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../../docs/${f}`, import.meta.url), 'utf8'));
  assert.deepEqual(checkPlan(read('tasks.json'), { schema, prd: releases(read('acceptance.json')) }).errors, []);
});

test('VERIFICATION.md lists the gates that exist', () => {
  const here = (f) => fileURLToPath(new URL(`../../${f}`, import.meta.url));
  const listed = /<!-- gates:start -->\n([\s\S]*?)<!-- gates:end -->/.exec(readFileSync(here('docs/VERIFICATION.md'), 'utf8'))[1].trim();
  assert.equal(listed, execFileSync('node', [here('scripts/verify.mjs'), '--list'], { encoding: 'utf8' }).trim());
});

test('what can start', () => {
  const list = [task('S1-01', { status: 'done' }), task('S1-02', { deps: ['S1-01'] }), task('S1-03', { deps: ['S1-02'] }), task('S1-04', { status: 'doing', files: ['src/x/**'] }), task('S1-05', { files: ['src/x/y.ts'] })];
  assert.deepEqual(ready(list).map((t) => t.id), ['S1-02']);
  assert.deepEqual(ready(list.map((t) => (t.id === 'S1-02' ? { ...t, status: 'passed' } : t))).map((t) => t.id), ['S1-03']);
});

test('ids come with their release', () => assert.deepEqual([...releases({ criteria: [{ id: 'A-1', release: 'R1' }] })], [['A-1', 'R1']]));

test('a done task needs a test that names each id', () => {
  const tested = testedIds([{ path: 'a', text: "it('[A-1] works', f)\nit.skip('[A-2] later', f)" }]);
  assert.deepEqual([...tested], ['A-1']);
  assert.equal(missing([task('S1-01', { status: 'done', accept: ['A-1', 'A-2'] })], tested, new Set()).length, 1);
  assert.equal(missing([task('S1-01', { status: 'done', accept: ['A-1', 'A-2'] })], tested, new Set(['A-2'])).length, 0);
  assert.equal(missing([task('S1-01', { accept: ['A-9'] })], tested, new Set()).length, 0);
});
