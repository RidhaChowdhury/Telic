/** Runs the real hook scripts in a small throwaway repository. */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('../..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'hooks-'));
const git = (...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
const put = (path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const clean = { ...process.env };
for (const k of ['TELIC_UNATTENDED', 'TELIC_OWNER_YES', 'GITHUB_REF_NAME']) delete clean[k];

before(() => {
  for (const d of ['.claude/hooks', 'scripts/checks', 'scripts/release', 'scripts/tasks']) cpSync(join(HERE, d), join(dir, d), { recursive: true });
  git('init', '-q', '-b', 'build/r1');
  put('src/data/db/migrations.ts', 'export const MIGRATIONS = [\n  [`CREATE TABLE a (id TEXT)`],\n];\n');
  put('src/app/a.tsx', 'export {};\n');
  put('docs/tasks.json', JSON.stringify({ steps: [], tasks: [{ id: 'S1-01', files: ['src/app/**'], deps: [], status: 'doing' }, { id: 'S1-02', files: ['src/ui/**'], deps: [], status: 'doing' }] }));
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('checkout', '-qb', 'build/s1-01');
});

const hook = (name, input, env = {}) => {
  const r = spawnSync('node', [join(dir, '.claude/hooks', name)], { input: typeof input === 'string' ? input : JSON.stringify({ cwd: dir, ...input }), encoding: 'utf8', env: { ...clean, ...env } });
  return { ...r, decision: r.stdout ? JSON.parse(r.stdout).hookSpecificOutput?.permissionDecision : undefined };
};
const bash = (command, env, more) => hook('guard.mjs', { tool_name: 'Bash', tool_input: { command }, ...more }, env);
const edit = (path, a, b, more) => hook('guard.mjs', { tool_name: 'Edit', tool_input: { file_path: join(dir, path), old_string: a, new_string: b }, ...more });

test('a yes is asked for when the owner is there, and refused when he is away', () => {
  assert.equal(bash('git push origin main').decision, 'ask');
  const away = bash('git push origin main', { TELIC_UNATTENDED: '1' });
  assert.equal(away.decision, 'deny');
  assert.match(away.stdout, /BLOCKED\.md/);
  assert.equal(bash('git push', { TELIC_UNATTENDED: '1' }).decision, undefined);
});

test('a real migration file is held, and may grow', () => {
  assert.equal(edit('src/data/db/migrations.ts', 'id TEXT', 'id INT').decision, 'deny');
  assert.equal(edit('src/data/db/migrations.ts', '],\n];', '],\n  [`CREATE TABLE b (id TEXT)`],\n];').decision, undefined);
});

test('a lane is held to its task', () => {
  const lane = { agent_type: 'implementer' };
  assert.match(edit('src/app/a.tsx', 'x', 'y', lane).stdout, /which task/);
  execFileSync('node', ['scripts/tasks/tasks.mjs', 'start', 's1-01'], { cwd: dir, env: clean });
  assert.equal(edit('src/app/a.tsx', 'x', 'y', lane).decision, undefined);
  assert.match(edit('src/ui/b.tsx', 'x', 'y', lane).stdout, /belongs to S1-02/);
  assert.equal(edit('src/domain/c.ts', 'x', 'y', lane).decision, undefined);
  assert.equal(bash('echo x > ../../ui/b.tsx', {}, { cwd: join(dir, 'src/app/deep'), ...lane }).decision, 'deny');
  assert.equal(bash('echo x > /tmp/anything.txt', {}, lane).decision, undefined);
});

test('a hook that cannot read its input fails, so the call is stopped', () => assert.equal(hook('guard.mjs', 'nonsense').status, 1));

test('an agent may not stop while the checks fail, but is not trapped', () => {
  put('scripts/verify.mjs', "console.log('types: broken'); process.exit(1);\n");
  put('src/app/a.tsx', 'export const a = 1;\n');
  const first = hook('before-stop.mjs', { hook_event_name: 'Stop' });
  assert.equal(first.status, 2);
  assert.match(first.stderr, /types: broken/);
  const again = hook('before-stop.mjs', { hook_event_name: 'Stop' });
  assert.equal(again.status, 0);
  assert.match(again.stdout, /still failing/);
  put('src/app/a.tsx', 'export const a = 2;\n');
  assert.equal(hook('before-stop.mjs', { hook_event_name: 'Stop' }).status, 2);
  put('scripts/verify.mjs', 'process.exit(0);\n');
  assert.equal(hook('before-stop.mjs', { hook_event_name: 'Stop' }).status, 0);
});
