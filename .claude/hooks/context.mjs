/** Looks up what the policy needs to know about the checkout a tool call acts on. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

export function git(cwd, ...args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
  } catch {
    return null;
  }
}

/** The checkout a folder belongs to: a lane's worktree, not the main one. */
export function rootOf(dir) {
  let d = dir;
  while (!existsSync(d) && dirname(d) !== d) d = dirname(d);
  return git(d, 'rev-parse', '--show-toplevel')?.trim() || null;
}

export const taskFile = (root) => join(resolve(root, git(root, 'rev-parse', '--git-dir')?.trim() ?? '.git'), 'telic-task');

/** The task this worktree is on, or null. Kept in its git folder, so it is never committed or shared. */
export function currentTask(root) {
  try {
    const id = readFileSync(taskFile(root), 'utf8').trim();
    return JSON.parse(readFileSync(join(root, 'docs/tasks.json'), 'utf8')).tasks.find((t) => t.id === id) ?? null;
  } catch {
    return null;
  }
}

/** Tasks under way beside this one, as this checkout knows them. */
function otherTasks(root, mine) {
  try {
    return JSON.parse(readFileSync(join(root, 'docs/tasks.json'), 'utf8')).tasks.filter((t) => t.status === 'doing' && t.id !== mine?.id);
  } catch {
    return [];
  }
}

/** Where shipped work lives. */
export const baseRef = (root) => ['origin/build/r1', 'build/r1', 'origin/workout-pages'].find((r) => git(root, 'rev-parse', '--verify', '--quiet', r)) ?? 'HEAD';

export function contextFor(root, input, dir = root) {
  const task = currentTask(root);
  return {
    rel: (path) => relativeTo(root, resolve(dir, path)),
    at: (path) => {
      const next = resolve(dir, path.replace(/^~(?=\/|$)/, process.env.HOME ?? '~'));
      const other = rootOf(next);
      return other && contextFor(other, input, next);
    },
    branch: git(root, 'branch', '--show-current')?.trim() ?? '',
    now: new Date(),
    env: process.env,
    agent: input.agent_type ?? null,
    task,
    others: otherTasks(root, task),
    shipped: (path) => git(root, 'show', `${baseRef(root)}:${path}`),
    // Unknown (no such branch on GitHub yet) counts as nothing: the first push of the branch is the owner's.
    ahead: () => git(root, 'diff', '--name-only', 'origin/build/r1...HEAD')?.split('\n').filter(Boolean) ?? [],
  };
}

export function relativeTo(root, path) {
  const rel = relative(root, isAbsolute(path) ? path : resolve(root, path)).replace(/\\/g, '/');
  return rel.startsWith('../') || rel === '..' || isAbsolute(rel) ? null : rel;
}
