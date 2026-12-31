#!/usr/bin/env node
/**
 * The only way to start a phone build.
 *   npm run release:build               goes to TestFlight, for the owner's team
 *   npm run release:build -- preview    goes on the owner's iPhone from its page on expo.dev
 *   npm run release:build -- preview-no-new-signing    the same without the Lock Screen timer, if signing ever breaks
 *
 * Reads the checks and the browser flows on GitHub, then starts the full walk with a phone build after it. A lean walk
 * never leads to one. GitHub counts the builds right before it (build-budget.mjs), because only GitHub can ask Expo.
 */
import { execFileSync } from 'node:child_process';
import { checkRuns, checksMissing, PHONE_BUILD, REPO, startWalk } from './github.mjs';
import { RELEASE_BRANCH } from './rule.mjs';

const profile = process.argv[2] ?? PHONE_BUILD.phone_profile;
if (!['production', 'preview', 'preview-no-new-signing'].includes(profile) || process.argv.length > 3) {
  console.error('No build. Say nothing for TestFlight, or preview for the build that is installed from expo.dev.');
  process.exit(1);
}
execFileSync('git', ['fetch', '-q', 'origin', RELEASE_BRANCH]);
const file = execFileSync('git', ['show', `origin/${RELEASE_BRANCH}:.github/workflows/ios-smoke.yml`], { encoding: 'utf8' });
if (!file.includes('scripts/release/build-budget.mjs')) {
  console.error('No build. ios-smoke.yml does not check the build count.');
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
startWalk(RELEASE_BRANCH, { ...PHONE_BUILD, phone_profile: profile, sha });
console.log(`Started a full walk of ${RELEASE_BRANCH} with a ${profile} build after it.`);
