#!/usr/bin/env node
/**
 * The only way into the release branch.
 *   npm run release:merge -- build/cand-3
 *
 * Refuses unless the owner's rule allows it, and tests, types, lint and the whole simulator walk
 * passed on exactly the commit that will land. It lands by fast-forward, so what was walked is what is merged.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { walkJobs, walkPassed } from './github.mjs';
import { mayMerge, RELEASE_BRANCH } from './rule.mjs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const stop = (why) => {
  console.error(`Not merged. ${why}`);
  process.exit(1);
};

const from = process.argv[2];
if (!from || from.startsWith('-')) stop('Say which branch: npm run release:merge -- build/cand-3');
const rule = mayMerge(new Date());
if (!rule.ok) stop(rule.reason);

if (git('status', '--porcelain')) stop('There are uncommitted changes.');
git('fetch', 'origin', RELEASE_BRANCH, from);
const sha = git('rev-parse', `origin/${from}`);
if (git('rev-parse', 'HEAD') !== sha) stop(`Check out ${from} at ${sha.slice(0, 7)} first, so the checks run on what will land.`);
if (spawnSync('git', ['merge-base', '--is-ancestor', `origin/${RELEASE_BRANCH}`, sha]).status !== 0)
  stop(`${RELEASE_BRANCH} has moved on. Bring it into ${from}, then check and walk again.`);

if (spawnSync('node', ['scripts/verify.mjs'], { stdio: 'inherit' }).status !== 0) stop('npm run verify failed.');
let jobs;
try {
  jobs = walkJobs(sha);
} catch (e) {
  stop(`Could not read the walk from GitHub: ${e.message.split('\n')[0]}`);
}
if (!walkPassed(jobs)) stop(`The full simulator walk has not passed on ${sha.slice(0, 7)}.`);

git('push', 'origin', `${sha}:refs/heads/${RELEASE_BRANCH}`);
console.log(`Merged ${from} into ${RELEASE_BRANCH} at ${sha.slice(0, 7)} (${rule.reason}).`);
