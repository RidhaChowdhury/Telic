#!/usr/bin/env node
/**
 * Stop and SubagentStop. An agent that changed code may not finish while the quick checks fail.
 * The same failing code is not checked twice in a row: if nothing changed since the last refusal, it may
 * stop, and the result says so. That keeps a stuck agent from going round in circles.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { baseRef, git, rootOf } from './context.mjs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const root = rootOf(input.cwd ?? process.cwd());
if (!root || !existsSync(join(root, 'scripts/verify.mjs'))) process.exit(0);

const code = ['src', 'server', 'tests', 'scripts', '.claude', '.maestro', 'package.json', 'docs/tasks.json', 'docs/contracts'];
const status = git(root, 'status', '--porcelain', '--untracked-files=all', '--', ...code) ?? '';
const ahead = git(root, 'diff', '--name-only', `${baseRef(root)}...HEAD`, '--', ...code) ?? '';
if (!status.trim() && !ahead.trim()) process.exit(0);

const hash = createHash('sha256').update(git(root, 'rev-parse', 'HEAD') ?? '').update(git(root, 'diff', 'HEAD', '--', ...code) ?? '');
for (const line of status.split('\n').filter((l) => l.startsWith('??'))) hash.update(line).update(readFileSync(join(root, line.slice(3).replace(/^"|"$/g, ''))));
const key = hash.digest('hex');
const stateFile = join(resolve(root, git(root, 'rev-parse', '--git-dir').trim()), 'telic-verify.json');
let last = {};
try {
  last = JSON.parse(readFileSync(stateFile, 'utf8'));
} catch {
  // First time.
}
if (last.key === key) {
  if (!last.ok) process.stdout.write(JSON.stringify({ systemMessage: 'Stopped with the quick checks still failing.' }));
  process.exit(0);
}

const run = spawnSync(process.execPath, ['scripts/verify.mjs', '--tier', 'fast'], { cwd: root, encoding: 'utf8', timeout: 170_000, maxBuffer: 1 << 26 });
const ok = run.status === 0;
writeFileSync(stateFile, JSON.stringify({ key, ok }));
if (!ok) {
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim().split('\n').slice(-60).join('\n');
  console.error(`The quick checks fail, so this is not finished.\n${out || 'They took too long.'}\nFix the cause. If it cannot be fixed after three tries, report it as blocked.`);
  process.exit(2);
}
