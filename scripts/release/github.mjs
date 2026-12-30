/** Reads and starts GitHub Actions runs through `gh api`. */
import { execFileSync } from 'node:child_process';
import { active, readParts } from '../checks/parts.mjs';

export const REPO = process.env.GITHUB_REPOSITORY || 'RidhaChowdhury/Telic';
const api = (...args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

/** The walk jobs that must all be green, one per Mac: every part in .maestro/parts.json with a flow, and never fewer than these. */
export const WALK_PARTS = ['start', 'workout', 'history'];
export const walkParts = (parts = readParts()) => [...new Set([...WALK_PARTS, ...active(parts).map((p) => p.part)])];

/** True only when the newest finished try of every walk part passed. */
export function walkPassed(jobs, parts = walkParts()) {
  return parts.every((part) => {
    const tries = jobs.filter((j) => j.name === `walk (${part})` && j.completed_at).sort((a, b) => a.completed_at.localeCompare(b.completed_at));
    return tries.at(-1)?.conclusion === 'success';
  });
}

/** A pull request's run tests a merge that nobody will land, so only a run of the branch itself counts. */
export const ofTheBranch = (runs) => runs.filter((r) => r.event === 'workflow_dispatch' || r.event === 'push');

export function walkJobs(sha) {
  const { workflow_runs: runs } = JSON.parse(api(`repos/${REPO}/actions/workflows/ios-smoke.yml/runs?head_sha=${sha}&per_page=20`));
  return ofTheBranch(runs).flatMap((r) => JSON.parse(api(`repos/${REPO}/actions/runs/${r.id}/jobs?filter=all&per_page=100`)).jobs);
}

export function startWalk(ref, inputs = {}) {
  const extra = Object.entries(inputs).flatMap(([k, v]) => ['-f', `inputs[${k}]=${v}`]);
  api('-X', 'POST', `repos/${REPO}/actions/workflows/ios-smoke.yml/dispatches`, '-f', `ref=${ref}`, ...extra);
}
