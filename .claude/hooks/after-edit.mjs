#!/usr/bin/env node
/** PostToolUse. Formats the edited file, then lints it. Problems go back to the agent at once. */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { relativeTo, rootOf } from './context.mjs';

const { tool_input: args = {} } = JSON.parse(readFileSync(0, 'utf8'));
const file = args.file_path;
const root = file && rootOf(dirname(file));
const path = root && relativeTo(root, file);
if (!path || !/^(src|server\/src|tests)\/.*\.tsx?$/.test(path) || !existsSync(file) || !existsSync(join(root, 'node_modules/eslint'))) process.exit(0);

const run = (tool, ...a) => spawnSync(process.execPath, [join(root, 'node_modules', tool), ...a], { cwd: root, encoding: 'utf8', timeout: 25_000 });
run('prettier/bin/prettier.cjs', '--write', '--log-level', 'error', path);
const lint = run('eslint/bin/eslint.js', '--no-warn-ignored', '--max-warnings', '0', path);
if (lint.status === 1) {
  console.error(`${lint.stdout.trim()}\nFix these now. Do not switch the rule off.`);
  process.exit(2);
}
