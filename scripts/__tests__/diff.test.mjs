import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { collect, drawings, problems, widened } from '../checks/diff.mjs';

const base = { changed: [], tracked: [], drawn: drawings(null), commits: [], migrations: [], todo: { before: null, now: [] }, task: null, lane: false };
const add = (path, ...added) => ({ ...base, changed: [{ path, added }] });
const has = (d, re) => assert.ok(problems(d).some((p) => re.test(p)), `${re} not in ${JSON.stringify(problems(d))}`);
const clean = (d) => assert.deepEqual(problems(d), []);
const commit = (over) => ({ ...base, commits: [{ sha: 'abcdef1234', author: 'Ridha Chowdhury <x@users.noreply.github.com>', message: 'Food', files: [], ...over }] });

test('code may not hide problems or promise features', () => {
  for (const line of ['// eslint-disable-next-line', '// @ts-ignore', 'const x = y as any;', 'it.skip("x")', '<Text>Coming soon</Text>', '// TODO later', 'Your injury risk climbs']) has(add('src/app/food.tsx', line), /food\.tsx/);
  for (const line of ['placeholder="Search foods"', 'const company = 1;', 'expect(x).toBe(1)']) clean(add('src/app/food.tsx', line));
  clean(add('src/domain/__tests__/a.test.ts', 'expect(copy).not.toMatch(/injury risk/)'));
  clean(add('docs/PRD.md', 'TODO: Coming soon'));
});

test('secrets and licensed files are found anywhere', () => {
  has(add('docs/x.md', `key ${'sk-ant-'}abcdefghijklmnop`), /secret/);
  has({ ...base, tracked: ['src/generated/exercises.json'] }, /public repository/);
  has({ ...base, tracked: ['.design/today.png'] }, /public repository/);
});

test('our own exercise pictures may be committed, and nobody else\'s', () => {
  const drawn = drawings(JSON.stringify({ squat: { poses: ['start', 'end'] }, plank: { poses: ['start'] } }));
  clean({ ...base, drawn, tracked: ['assets/exercises/manifest.json', 'assets/exercises/squat-end.webp', 'assets/exercises/plank-thumb.webp'] });
  has({ ...base, drawn, tracked: ['assets/exercises/squat-peak.webp'] }, /not one of our own/);
  has({ ...base, tracked: ['assets/exercises/squat-start.webp'] }, /not one of our own/);
  has({ ...base, drawn, tracked: ['assets/repdb/squat-start.webp'] }, /public repository/);
});

test('commits are the owner\'s, and tests are written apart', () => {
  clean(commit({ files: ['src/a.ts'] }));
  has(commit({ author: 'Claude <noreply@anthropic.com>' }), /owner's alone/);
  has(commit({ message: 'x\n\nCo-Authored-By: Claude <noreply@anthropic.com>' }), /co-author/);
  has(commit({ files: ['tests/acceptance/a.test.ts', 'src/a.ts'] }), /written apart/);
  clean(commit({ files: ['tests/acceptance/a.test.ts', 'docs/build/LOG.md'] }));
});

test('a lane stays in its files', () => {
  const lane = (path, over = {}) => ({ ...add(path), lane: true, task: { id: 'S3-01', files: ['src/domain/food/**'], ...over } });
  clean(lane('src/domain/food/a.ts'));
  clean(lane('src/ui/a.tsx'));
  assert.deepEqual(widened(lane('src/ui/a.tsx')), ['src/ui/a.tsx']);
  for (const p of ['package.json', 'scripts/ci/say-yes.sh']) has(lane(p), /not in the files of S3-01/);
  has(lane('eslint.config.js', { files: ['eslint.config.js'] }), /rule file/);
  clean(lane('eslint.config.js', { files: ['eslint.config.js'], owner: true }));
  has(lane('scripts/ci/flow.sh', { files: ['scripts/ci/**'] }), /rule file/);
  for (const p of ['docs/tasks.json', 'docs/PRD.md', 'docs/acceptance.json']) has(lane(p, { files: ['docs/**'] }), /only the lead/);
  has({ ...lane('src/ui/a.tsx'), others: [{ id: 'S2-05', files: ['src/ui/**'] }] }, /belongs to S2-05/);
  for (const p of ['scripts/ci/flow.sh', 'docs/tasks.json', 'package.json']) {
    clean({ ...lane(p), own: new Set() });
    assert.equal(problems({ ...lane(p), own: new Set([p]) }).length, 1, p);
  }
});

test('a deleted or changed migration is found', () => {
  has({ ...base, migrations: [{ path: 'server/migrations/0001.sql', before: 'a', after: null }] }, /migration/);
  has({ ...base, migrations: [{ path: 'server/migrations/0001.sql', before: 'a', after: 'b' }] }, /migration/);
  clean({ ...base, migrations: [{ path: 'server/migrations/0002.sql', before: null, after: 'b' }] });
});

test('the list of old boundary breaks only shrinks', () => {
  clean({ ...base, todo: { before: null, now: ['a.ts', 'b.ts'] } });
  clean({ ...base, todo: { before: ['a.ts', 'b.ts'], now: ['a.ts'] } });
  has({ ...base, todo: { before: ['a.ts'], now: ['a.ts', 'c.ts'] } }, /only get shorter.*c\.ts/);
});

test('a branch built on passed work answers only for its own changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diff-'));
  const run = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  const put = (p, text) => (mkdirSync(join(dir, dirname(p)), { recursive: true }), writeFileSync(join(dir, p), text));
  const save = (m) => (run('add', '-A'), run('-c', 'user.name=R', '-c', 'user.email=r@example.com', 'commit', '-qm', m));
  const task = (id, over) => ({ id, deps: [], files: [], status: 'doing', ...over });
  const { GITHUB_REF_NAME: name } = process.env;
  delete process.env.GITHUB_REF_NAME;
  try {
    const found = () => problems(collect(dir)).join();
    const plan = (over) => JSON.stringify({ tasks: [task('S1-01', { status: 'passed', files: ['scripts/ci/**'] }), task('S1-02', { deps: ['S1-01'], files: ['src/a/**'], ...over })] });
    run('init', '-q', '-b', 'build/r1');
    put('scripts/ci/flow.sh', 'zero');
    put('docs/tasks.json', plan());
    save('long ago');
    run('update-ref', 'refs/remotes/origin/build/cand-1', 'HEAD');
    put('scripts/ci/flow.sh', 'one');
    save('base');
    run('update-ref', 'refs/remotes/origin/build/r1', 'HEAD');
    put('scripts/ci/flow.sh', 'two');
    save('passed work');
    run('update-ref', 'refs/remotes/origin/build/s1-01', 'HEAD');
    run('switch', '-qc', 'build/s1-02');
    put('src/a/x.ts', 'export const x = 1;');
    save('own work');
    assert.equal(found(), '');
    for (const text of ['three', 'zero']) {
      put('scripts/ci/flow.sh', text);
      assert.match(found(), /flow\.sh: a rule file changed/, text);
    }
    put('docs/tasks.json', plan({ owner: true, files: ['**'] }));
    assert.match(found(), /flow\.sh: a rule file changed/, 'a branch cannot make itself a set-up task');
    assert.match(found(), /tasks\.json: only the lead/);
    save('all of it');
    run('update-ref', 'refs/remotes/origin/claude/x', 'HEAD');
    assert.match(found(), /flow\.sh: a rule file changed/, 'putting its work on another branch does not make it checked');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    if (name !== undefined) process.env.GITHUB_REF_NAME = name;
  }
});
