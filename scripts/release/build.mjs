#!/usr/bin/env node
/**
 * The only way to start a phone build.
 *   npm run release:build
 *
 * Checks the date here, then starts the full walk with a phone build after it. A lean walk never leads to one. GitHub checks the date and
 * the count of 4 again right before the build (build-budget.mjs), because only GitHub can ask Expo.
 */
import { execFileSync } from 'node:child_process';
import { PHONE_BUILD, startWalk } from './github.mjs';
import { mayBuild, RELEASE_BRANCH } from './rule.mjs';

// The count is not known here, so zero lets the date decide. GitHub has the last word on the count.
const rule = mayBuild(new Date(), 0);
if (!rule.ok) {
  console.error(`No build. ${rule.reason}`);
  process.exit(1);
}
const file = execFileSync('git', ['show', `origin/${RELEASE_BRANCH}:.github/workflows/ios-smoke.yml`], { encoding: 'utf8' });
if (!file.includes('scripts/release/build-budget.mjs')) {
  console.error('No build. ios-smoke.yml does not check the build count yet (task S0-05).');
  process.exit(1);
}
startWalk(RELEASE_BRANCH, PHONE_BUILD);
console.log(`Started a full walk of ${RELEASE_BRANCH} with a TestFlight build for the owner's team after it.`);
