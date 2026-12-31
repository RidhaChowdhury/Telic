#!/usr/bin/env node
/**
 * The only way into the release branch.
 *   npm run release:merge -- build/cand-3
 *
 * The owner's rule of December 30, 2026 (docs/GUARDRAILS.md, section 3). On exactly the commit that will land:
 *   every check of npm run verify, and every browser flow: read from GitHub's green run of the push, or run here.
 *     A branch that changes what GitHub runs is never believed on GitHub's word: a job emptied by it is green too
 *   a lean walk, or the full one, when the iPhone side changed (iphone-side.mjs)
 * It lands by fast-forward, so what was tested is what is merged.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRuleFile } from '../../.claude/hooks/policy.mjs';
import { readLean, readParts } from '../checks/parts.mjs';
import { checkRuns, checkSays, leanMissing, leanWalkParts, REPO, walkFailed, walkMissing, walkParts, walkRuns } from './github.mjs';
import { changedBetween, iphoneSide } from './iphone-side.mjs';
import { mayMerge, RELEASE_BRANCH } from './rule.mjs';

class Refused extends Error {}
/** Every refusal says what is missing and the one command that gets it. */
const stop = (missing, command) => {
  throw new Refused(`${missing}\n  ${command}`);
};

/** What the program itself said, when it said anything. */
const firstLine = (e) => (e.stderr?.trim() || e.message).split('\n')[0];

/** The jobs of checks.yml, and the same thing run here. */
export const PROOF = [
  { job: 'verify', what: 'The checks', here: ['node', 'scripts/verify.mjs'], again: 'npm run verify' },
  { job: 'flows', what: 'The browser flows', here: ['node', 'scripts/flows/run.mjs'], again: 'npm run flows' },
];

/** What `npm ci` reads or runs. It comes before the checks and before the walk's list is read, and could rewrite either. */
const INSTALL = ['.npmrc', 'package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'binding.gyp', 'scripts/fetch-exercises.mjs'];
/** What decides what GitHub runs in those jobs. */
const JOBS = ['.github/workflows/checks.yml', ...INSTALL];
/** What decides whether a walk is green. The lean walk of a branch that changes it is not believed, because the branch could have emptied its list. */
const WALK = /^(\.github\/workflows\/ios-smoke\.yml$|scripts\/ci\/|scripts\/checks\/parts\.mjs$|scripts\/flows\/iphone-only\.|\.maestro\/.*\.sh$|fingerprint\.config\.|\.fingerprintignore$)/;
const changesWalk = (path) => WALK.test(path) || INSTALL.includes(path);
/** Not rule files, because a task may list them, but they decide what a check sees. Landing names them too. */
const JUDGES = /^(scripts\/(looks|contracts|__tests__)\/|scripts\/foods\/.*\.test\.mjs$|docs\/contracts\/redocly\.yaml$)/;

/** The packages that are installed here and are not those of the lock file. What is left out for this system is not missed. */
export function wrongPackages(root = '.') {
  const read = (path) => (existsSync(join(root, path)) ? (JSON.parse(readFileSync(join(root, path), 'utf8')).packages ?? {}) : {});
  const [asked, here] = [read('package-lock.json'), read('node_modules/.package-lock.json')];
  return Object.keys({ ...asked, ...here }).filter((path) => {
    if (!path || asked[path]?.link) return false;
    if (!here[path]) return !asked[path].optional && !asked[path].peer && !asked[path].devOptional;
    return here[path].version !== asked[path]?.version || here[path].integrity !== asked[path]?.integrity;
  });
}

export const startWalk = (branch, walk) => `gh api -X POST repos/${REPO}/actions/workflows/ios-smoke.yml/dispatches -f ref=${branch} -f 'inputs[walk]=${walk}'`;

/** Refuses unless a walk covers what changed on the iPhone side. A full walk alone always does, and it is the only one that does when the branch changes the walk. */
function needWalk({ changes, sha, from, root, readRuns }) {
  const side = iphoneSide(changes.changes, changes);
  if (!side.length) return 'Nothing changed that only an iPhone can show, so no walk is asked for.';
  const files = `${side.slice(0, 3).map((c) => `${c.path} (${c.why})`).join(', ')}${side.length > 3 ? ` and ${side.length - 3} more` : ''}`;
  let runs;
  try {
    runs = readRuns(sha);
  } catch (e) {
    stop(`The iPhone side changed: ${files}. The walk could not be read from GitHub: ${firstLine(e)}`, 'gh auth status');
  }
  const jobs = runs.flatMap((r) => r.jobs);
  const full = walkMissing(jobs, walkParts(readParts(root)));
  if (!full.length) return 'The full walk passed.';
  const itsOwn = changes.changes.map((c) => c.path).filter(changesWalk);
  const missing = itsOwn.length ? full : leanMissing(jobs, leanWalkParts(readLean(root)));
  // Nobody has to play the full walk, but what it found on this commit counts.
  const red = walkFailed(jobs, full);
  if (red.length) stop(`A full walk of ${sha.slice(0, 7)} failed: ${red.join(', ')}. Fix it, or play it again if the machine was at fault.`, `gh run rerun ${runs.find((r) => r.jobs.some((j) => red.includes(j.name))).id} -R ${REPO} --failed`);
  if (!missing.length) return 'The lean walk passed.';
  // A lean walk that is going is no use to a branch that needs the full one.
  const going = runs.find((r) => r.status !== 'completed' && !(itsOwn.length && r.jobs.some((j) => j.name.startsWith('lean walk'))));
  const why = `The iPhone side changed: ${files}. ${itsOwn.length ? `This branch changes the walk (${itsOwn.join(', ')}), so only a full walk counts. ` : ''}Not green on ${sha.slice(0, 7)}: ${missing.join(', ')}.`;
  if (going) stop(`${why} A walk of it is still going.`, `gh run watch ${going.id} -R ${REPO}`);
  return stop(why, startWalk(from, itsOwn.length ? 'full' : 'lean'));
}

/**
 * @param {string|undefined} from the branch to land
 * @param {object} io what the tests replace. `run` starts a program and says whether it passed. The program hears the branch's name, because HEAD may be detached. `now` is asked twice, because the checks take a while
 */
export function land(from, { root = '.', now = () => new Date(), env = process.env, checks = checkRuns, walks = walkRuns, run = ([cmd, ...args]) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, GITHUB_REF_NAME: from } }).status === 0, say = console.log } = {}) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const inside = (older, newer) => spawnSync('git', ['merge-base', '--is-ancestor', older, newer], { cwd: root }).status === 0;
  const bringIn = `git merge origin/${RELEASE_BRANCH} && git push origin HEAD:${from}`;
  const allowed = () => {
    const rule = mayMerge(now(), env);
    if (!rule.ok) throw new Refused(rule.reason);
    return rule.reason;
  };

  if (!from || from.startsWith('-')) stop('Say which branch.', 'npm run release:merge -- build/cand-3');
  allowed();
  if (git('status', '--porcelain')) stop('There are uncommitted changes.', 'git add -A && git commit');
  try {
    git('fetch', 'origin', RELEASE_BRANCH, from);
  } catch (e) {
    stop(`${from} could not be fetched from GitHub: ${firstLine(e)}`, `git push origin HEAD:${from}`);
  }
  const sha = git('rev-parse', `origin/${from}`);
  const short = sha.slice(0, 7);
  if (git('rev-parse', 'HEAD') !== sha)
    if (inside(sha, 'HEAD')) stop(`HEAD is ahead of ${from} on GitHub, which is at ${short}.`, `git push origin HEAD:${from}`);
    else stop(`HEAD is not what will land: ${from} at ${short}.`, `git checkout --detach origin/${from}`);
  if (!inside(`origin/${RELEASE_BRANCH}`, sha)) stop(`${RELEASE_BRANCH} has moved on and is not in ${from}. What is tested has to hold it.`, bringIn);

  const base = `origin/${RELEASE_BRANCH}`;
  const changes = changedBetween(base, sha, root);
  const paths = changes.changes.map((c) => c.path);
  // Those who made the proof followed the branch's own version of these. Nobody should have to find that out later.
  const rules = paths.filter((path) => isRuleFile(path) || JOBS.includes(path) || changesWalk(path) || JUDGES.test(path));
  if (rules.length) say(`This branch changes what judges it, and the proof, the walk too, went by its own version. Read these changes: ${rules.join(', ')}`);
  // What takes no time comes first, so nobody waits for the checks to hear that a walk is missing.
  say(needWalk({ changes, sha, from, root, readRuns: walks }));
  let runs = [];
  try {
    runs = checks(sha);
  } catch (e) {
    say(`GitHub's checks could not be read (${firstLine(e)}), so they run here.`);
  }
  const proof = PROOF.map((p) => ({ ...p, ...checkSays(runs, p.job, { sha, branch: from }) }));
  const itsOwn = paths.filter((path) => JOBS.includes(path));
  if (itsOwn.length) say(`This branch changes what GitHub runs (${itsOwn.join(', ')}), so a green run there proves nothing.`);
  for (const p of proof) if (p.state === 'failed') stop(`${p.what} failed on GitHub on ${short}. Fix it and push, or play it again if the machine was at fault.`, `gh run rerun ${p.run} -R ${REPO} --failed`);
  for (const p of proof) {
    if (p.state === 'passed' && !itsOwn.length) say(`${p.what} passed on GitHub on ${short} (run ${p.run}).`);
    else {
      say(itsOwn.length ? `${p.what} run here.` : `${p.what} have no finished, green run on GitHub on ${short}, so they run here.`);
      const wrong = wrongPackages(root);
      if (wrong.length) stop(`${p.what} would run on other packages than those of ${short}: ${wrong.slice(0, 3).join(', ')}${wrong.length > 3 ? ` and ${wrong.length - 3} more` : ''}.`, 'npm ci');
      if (!run(p.here)) stop(`${p.what} failed here on ${short}.`, p.again);
    }
  }
  // The checks take minutes, and this folder is not locked while they run.
  if (git('rev-parse', 'HEAD') !== sha || git('status', '--porcelain')) stop(`This folder changed while the checks ran, so they do not speak for ${short}.`, 'git status');
  const reason = allowed();

  try {
    git('push', 'origin', `${sha}:refs/heads/${RELEASE_BRANCH}`);
  } catch (e) {
    stop(`GitHub did not take it, so ${RELEASE_BRANCH} may have moved on meanwhile: ${firstLine(e)}`, bringIn);
  }
  say(`Merged ${from} into ${RELEASE_BRANCH} at ${short} (${reason}).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  try {
    land(process.argv[2]);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    console.error(`Not merged. ${e.message}`);
    process.exitCode = 1;
  }
