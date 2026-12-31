#!/usr/bin/env node
/**
 * The only way to start a phone build.
 *   npm run release:build
 *
 * Checks the date here, and the checks and the browser flows on GitHub, then starts the full walk with a phone build after it. A lean walk never leads to one. GitHub checks the date and
 * the count of 4 again right before the build (build-budget.mjs), because only GitHub can ask Expo.
 */
import { execFileSync } from 'node:child_process';
import { checkRuns, checksMissing, PHONE_BUILD, REPO, startWalk } from './github.mjs';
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
// The walk comes with the build. The checks and the browser flows have to be green already (docs/GUARDRAILS.md, section 3).
const sha = JSON.parse(execFileSync('gh', ['api', `repos/${REPO}/git/ref/heads/${RELEASE_BRANCH}`], { encoding: 'utf8' })).object.sha;
const missing = checksMissing(checkRuns(sha), { sha, branch: RELEASE_BRANCH });
if (missing.length) {
  console.error(`No build. Not green on GitHub on ${RELEASE_BRANCH} at ${sha.slice(0, 7)}: ${missing.join(', ')}.\n  gh run list -R ${REPO} --workflow checks.yml --branch ${RELEASE_BRANCH}`);
  process.exit(1);
}
// The walk stops if the branch has moved on since it was looked at.
startWalk(RELEASE_BRANCH, { ...PHONE_BUILD, sha });
console.log(`Started a full walk of ${RELEASE_BRANCH} with a TestFlight build for the owner's team after it.`);
