import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { flowFiles, matrix, problems, readParts } from '../checks/parts.mjs';
import { walkParts, walkPassed } from '../release/github.mjs';
import { countBuilds, mayBuild, mayMerge } from '../release/rule.mjs';

const at = (iso) => new Date(iso);
const IN = at('2027-01-05T09:00:00-06:00');
const build = (createdAt, platform = 'IOS', status = 'FINISHED') => ({ createdAt, platform, status });

test('the window is January 3 to 8 in Houston, not in UTC', () => {
  assert.equal(mayMerge(at('2027-01-03T05:59:59Z'), {}).ok, false);
  assert.equal(mayMerge(at('2027-01-03T06:00:00Z'), {}).ok, true);
  assert.equal(mayMerge(at('2027-01-09T05:59:59Z'), {}).ok, true);
  assert.equal(mayMerge(at('2027-01-09T06:00:00Z'), {}).ok, false);
  assert.equal(mayBuild(at('2027-01-09T06:00:00Z'), 0, {}).ok, false);
});

test('four builds, and not a fifth', () => {
  for (const n of [0, 1, 2, 3]) assert.equal(mayBuild(IN, n, {}).ok, true, String(n));
  for (const n of [4, 5, null, undefined, NaN]) assert.equal(mayBuild(IN, n, {}).ok, false, String(n));
  assert.equal(mayBuild(IN, 9, { TELIC_OWNER_YES: 'build:2027-01-05' }).ok, true);
  assert.equal(mayBuild(IN, 9, { TELIC_OWNER_YES: 'build:2027-01-04' }).ok, false);
  assert.equal(mayBuild(IN, 9, { TELIC_OWNER_YES: 'build:forever' }).ok, false);
});

test('every iPhone build since January 3 counts, also failed and cancelled ones', () => {
  const list = [build('2027-01-02T23:00:00-06:00'), build('2027-01-03T06:00:00.000Z'), build('2027-01-04T10:00:00Z', 'IOS', 'ERRORED'), build('2027-01-04T11:00:00Z', 'IOS', 'CANCELED'), build('2027-01-04T12:00:00Z', 'ANDROID')];
  assert.equal(countBuilds(list), 3);
  assert.equal(countBuilds([]), 0);
  for (const broken of [null, {}, 'x', [{}], [build('not a date')]]) assert.equal(countBuilds(broken), null);
});

test('the check GitHub runs refuses the fifth build and an unreadable list', () => {
  const dir = mkdtempSync(join(tmpdir(), 'budget-'));
  const run = (content) => {
    const file = join(dir, 'list.json');
    writeFileSync(file, content);
    const env = { ...process.env, TELIC_TEST_NOW: IN.toISOString() };
    delete env.TELIC_OWNER_YES;
    return spawnSync('node', [fileURLToPath(new URL('../release/build-budget.mjs', import.meta.url)), file], { encoding: 'utf8', env });
  };
  const n = (k) => JSON.stringify(Array.from({ length: k }, (_, i) => build(`2027-01-04T1${i}:00:00Z`)));
  assert.equal(run(n(3)).status, 0);
  assert.match(run(n(3)).stdout, /build 4 of 4/);
  assert.equal(run(n(4)).status, 1);
  assert.equal(run('not json').status, 1);
});

test('a walk counts only when every part passed in the end', () => {
  const job = (part, conclusion, completed_at) => ({ name: `walk (${part})`, conclusion, completed_at });
  const good = [job('start', 'success', '1'), job('workout', 'success', '1'), job('history', 'success', '1')];
  assert.equal(walkPassed(good), true);
  assert.equal(walkPassed(good.slice(1)), false);
  assert.equal(walkPassed([...good, job('start', 'failure', '2')]), false);
  assert.equal(walkPassed([job('start', 'cancelled', '0'), ...good]), true);
  assert.equal(walkPassed([]), false);
});

test('a new part counts from its first flow, and none of the first three can be dropped', () => {
  const job = (part, conclusion) => ({ name: `walk (${part})`, conclusion, completed_at: '1' });
  const parts = [{ part: 'start', flows: ['a'] }, { part: 'daily', flows: ['b'] }, { part: 'coach', flows: [] }];
  assert.deepEqual(walkParts(parts), ['start', 'workout', 'history', 'daily']);
  const three = [job('start', 'success'), job('workout', 'success'), job('history', 'success')];
  assert.equal(walkPassed(three, walkParts(parts)), false);
  assert.equal(walkPassed([...three, job('daily', 'success')], walkParts(parts)), true);
});

test('every flow is on exactly one Mac', () => {
  const parts = [{ part: 'start', flows: ['a', 'accept/b'], health: 'required' }, { part: 'coach', flows: [] }];
  assert.deepEqual(problems(parts, ['a', 'accept/b']), []);
  assert.match(problems(parts, ['a', 'accept/b', 'c'])[0], /c is on no Mac/);
  assert.match(problems(parts, ['a'])[0], /does not exist/);
  assert.match(problems([...parts, { part: 'new', flows: ['a'] }], ['a', 'accept/b'])[0], /twice/);
  assert.match(problems([{ part: 'start', flows: ['a; rm -rf x'] }], ['a; rm -rf x'])[0], /may hold/);
  assert.deepEqual(matrix(parts), { include: [{ part: 'start', flows: 'a accept/b', health: 'required' }] });
  assert.deepEqual(problems(readParts(), flowFiles()), []);
});
