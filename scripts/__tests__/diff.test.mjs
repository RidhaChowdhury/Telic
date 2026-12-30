import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawings, problems, widened } from '../checks/diff.mjs';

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
  for (const p of ['package.json', 'scripts/ci/flow.sh']) has(lane(p), /not in the files of S3-01/);
  has(lane('eslint.config.js', { files: ['eslint.config.js'] }), /rule file/);
  clean(lane('eslint.config.js', { files: ['eslint.config.js'], owner: true }));
  const on = (over) => ({ under: [{ files: ['scripts/ci/**', 'eslint.config.js'], ...over }] });
  clean(lane('scripts/ci/flow.sh', on()));
  has(lane('package.json', on()), /not in the files of S3-01/);
  has(lane('eslint.config.js', on()), /rule file/);
  clean(lane('eslint.config.js', on({ owner: true })));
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
