/** Reads and starts GitHub Actions runs through `gh api`. */
import { execFileSync } from 'node:child_process';
import { active, readLean, readParts } from '../checks/parts.mjs';

export const REPO = process.env.GITHUB_REPOSITORY || 'RidhaChowdhury/Telic';
const api = (...args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

/** The walk jobs that must all be green, one per Mac: every part in .maestro/parts.json with a flow, and never fewer than these. */
export const WALK_PARTS = ['start', 'workout', 'history'];
export const walkParts = (parts = readParts()) => [...new Set([...WALK_PARTS, ...active(parts).map((p) => p.part)])];

/** The same for the lean walk: both Macs of scripts/ci/lean-walk.json. */
export const LEAN_PARTS = ['health', 'phone'];
export const leanWalkParts = (lean = readLean()) => [...new Set([...LEAN_PARTS, ...lean.parts.map((p) => p.part)])];

/** How the newest finished try of a job ended. */
const ended = (jobs, name) => jobs.filter((j) => j.name === name && j.completed_at).sort((a, b) => a.completed_at.localeCompare(b.completed_at)).at(-1)?.conclusion;
const notGreen = (jobs, names) => names.filter((name) => ended(jobs, name) !== 'success');
/** Those that were played and failed. A try that is cancelled never had a Mac: it says nothing, and takes back no failure either. */
export const walkFailed = (jobs, names) => {
  const played = jobs.filter((j) => ['success', 'failure', 'timed_out'].includes(j.conclusion));
  return names.filter((name) => ['failure', 'timed_out'].includes(ended(played, name)));
};
export const walkMissing = (jobs, parts = walkParts()) => notGreen(jobs, parts.map((part) => `walk (${part})`));
export const leanMissing = (jobs, parts = leanWalkParts()) => notGreen(jobs, parts.map((part) => `lean walk (${part})`));

/** The full walk, which a phone build asks for. A lean walk never makes this true. */
export const walkPassed = (jobs, parts = walkParts()) => walkMissing(jobs, parts).length === 0;

/** A pull request's run tests a merge that nobody will land, so only a run of the branch itself counts. */
export const ofTheBranch = (runs) => runs.filter((r) => r.event === 'workflow_dispatch' || r.event === 'push');

/** The runs of one workflow on one commit, each with the jobs of all its tries. */
function runsOn(workflow, sha) {
  const { workflow_runs: runs } = JSON.parse(api(`repos/${REPO}/actions/workflows/${workflow}/runs?head_sha=${sha}&per_page=20`));
  return ofTheBranch(runs).map((r) => ({ ...r, jobs: JSON.parse(api(`repos/${REPO}/actions/runs/${r.id}/jobs?filter=all&per_page=100`)).jobs }));
}
export const walkRuns = (sha) => runsOn('ios-smoke.yml', sha);
export const checkRuns = (sha) => runsOn('checks.yml', sha);

/**
 * What the workflow Checks says about one of its jobs on exactly this commit, from the newest push of this branch:
 * { state: 'passed' | 'failed' | 'unknown', run }. Only a run that is finished and green as a whole passes. One that is
 * missing, cancelled, still going, of a pull request or of another branch says nothing, but a job that failed has failed.
 */
export function checkSays(runs, name, { sha, branch }) {
  const run = runs.filter((r) => r.event === 'push' && r.head_sha === sha && r.head_branch === branch).sort((a, b) => a.id - b.id).at(-1);
  const job = run?.jobs.filter((j) => j.name === name).sort((a, b) => a.run_attempt - b.run_attempt).at(-1);
  if (!job) return { state: 'unknown' };
  // A run that is still going has no conclusion yet.
  if (run.conclusion === 'success' && job.conclusion === 'success') return { state: 'passed', run: run.id };
  return ['failure', 'timed_out'].includes(job.conclusion) ? { state: 'failed', run: run.id } : { state: 'unknown' };
}

/** The jobs of Checks that are not green on this commit of the branch, which a phone build asks for. */
export const checksMissing = (runs, at) => ['verify', 'flows'].filter((name) => checkSays(runs, name, at).state !== 'passed');

/** A phone build comes after a full walk of the same commit. The workflow holds the two together. */
export const PHONE_BUILD = { walk: 'full', phone: 'true', phone_profile: 'production' };

export function startWalk(ref, inputs = {}) {
  const extra = Object.entries(inputs).flatMap(([k, v]) => ['-f', `inputs[${k}]=${v}`]);
  api('-X', 'POST', `repos/${REPO}/actions/workflows/ios-smoke.yml/dispatches`, '-f', `ref=${ref}`, ...extra);
}
