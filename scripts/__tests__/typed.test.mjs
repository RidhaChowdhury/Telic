/** Jest does not read types (jest.config.js), so the type checks have to: every TypeScript file is in one of them. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n');
/** The projects of the checks `types` and `server-types` in scripts/verify.mjs. */
const PROJECTS = ['tsconfig.json', 'server/tsconfig.json', 'server/evals/tsconfig.json'];

test('every TypeScript file is read by a type check', () => {
  const read = new Set(PROJECTS.flatMap((p) => run('npx', '--no', '--', 'tsc', '--listFilesOnly', '-p', p)).map((f) => relative(process.cwd(), f)));
  const files = run('git', 'ls-files', '--cached', '--others', '--exclude-standard', 'src/**/*.ts', 'server/src/**/*.ts', 'server/evals/**/*.ts', 'tests/**/*.ts');
  assert.ok(files.length > 300, `only ${files.length} files found`);
  assert.deepEqual(files.filter((f) => !read.has(f)), []);
});

test('the checks run those projects', () => {
  const gates = readFileSync('scripts/verify.mjs', 'utf8');
  for (const command of ['npx --no -- tsc --noEmit\'', ...PROJECTS.slice(1).map((p) => `tsc --noEmit -p ${p}`)]) assert.ok(gates.includes(command), command);
});
