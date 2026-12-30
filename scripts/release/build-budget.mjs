#!/usr/bin/env node
/**
 * Runs on GitHub right before a phone build, where the Expo token is. Exits 1 to refuse it.
 * The date and the count are checked here again, so no command typed elsewhere can get past them.
 *
 *   node scripts/release/build-budget.mjs            asks Expo for the list
 *   node scripts/release/build-budget.mjs list.json  reads a saved list (tests)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { countBuilds, mayBuild } from './rule.mjs';

function builds(file) {
  try {
    const text = file
      ? readFileSync(file, 'utf8')
      : execFileSync('npx', ['-y', 'eas-cli@latest', 'build:list', '--platform', 'ios', '--limit', '50', '--json', '--non-interactive'], { encoding: 'utf8' });
    return JSON.parse(text);
  } catch (e) {
    console.error(`Could not read the list of builds: ${e.message.split('\n')[0]}`);
    return null;
  }
}

const testing = process.argv[2] !== undefined;
const now = testing && process.env.TELIC_TEST_NOW ? new Date(process.env.TELIC_TEST_NOW) : new Date();
const answer = mayBuild(now, countBuilds(builds(process.argv[2])));
console.log(`${answer.ok ? 'Allowed' : 'Refused'}: ${answer.reason}`);
process.exit(answer.ok ? 0 : 1);
