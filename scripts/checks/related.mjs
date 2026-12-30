#!/usr/bin/env node
/** Runs the unit tests that touch what this branch changed. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { baseRef, git, rootOf } from '../../.claude/hooks/context.mjs';

const root = rootOf(process.cwd());
const from = git(root, 'merge-base', baseRef(root), 'HEAD')?.trim();
const names = [git(root, 'diff', '--name-only', from), git(root, 'ls-files', '--others', '--exclude-standard')].join('\n').split('\n');
const files = names.filter((f) => /^(src|server\/src|tests)\/.*\.tsx?$/.test(f) && existsSync(`${root}/${f}`));
if (!files.length) console.log('No code changed.');
else process.exit(spawnSync('npx', ['--no', '--', 'jest', '--findRelatedTests', '--passWithNoTests', ...files], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1);
