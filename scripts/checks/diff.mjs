#!/usr/bin/env node
/**
 * Holds the guardrails on what was actually changed, however it was changed. Hooks can be missed by an
 * unusual command; this reads the commits. Compares the branch with the release branch.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { baseRef, currentTask, git, rootOf } from '../../.claude/hooks/context.mjs';
import { ACCEPTANCE_FILES, isRuleFile, LEAD_ONLY, LISTED_ONLY } from '../../.claude/hooks/policy.mjs';
import { matches } from '../tasks/globs.mjs';
import { ancestors } from '../tasks/lib.mjs';
import { frozenChanged, isMigration } from './migrations.mjs';

const any = (globs, path) => globs.some((g) => matches(g, path));
const NOT_TRACKED = ['src/generated/**', 'assets/repdb/**', 'private/**', '.design/**', 'ios/**', 'android/**', '**/.env', '**/.env.local', '**/.dev.vars', '**/*.p8', '**/*.p12', '**/*.mobileprovision'];
const FREE = ['docs/build/**'];

const CODE = /^(src|server\/src)\/.*\.tsx?$/;
const TEST = /(__tests__|\.test\.)/;
/** What may not be added to code, and why. */
const LINES = [
  [/eslint-disable/, 'a lint rule is switched off'],
  [/@ts-(ignore|nocheck|expect-error)/, 'a type error is silenced'],
  [/\bas any\b|<any>/, '"any" hides a type error'],
  [/\b(it|test|describe)\.(skip|only|todo)\b|\bx(it|describe)\(/, 'a test is skipped'],
  [/coming soon|lorem ipsum|not (built|available|switched on) yet|arrives? in a later update/i, 'unfinished text'],
  [/\b(TODO|FIXME|HACK|XXX)\b/, 'unfinished work'],
];
const WORDS = [[/injury risk|cheat (day|meal)|no excuses|\blazy\b|\bguilt(y)?\b|bad food|earned? your (food|meal|calories)/i, 'wording the guardrails ban']];
const SECRETS = /sk-ant-[\w-]{10,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|sk_live_\w+|AuthKey_\w+\.p8/;

/** What this branch changed itself. What it took over unchanged from passed work was checked there. */
const own = (d, path) => d.lane && (!d.own || d.own.has(path));
const outside = (d, path) => own(d, path) && d.task && !any([...d.task.files, ...ACCEPTANCE_FILES, ...FREE], path);
/** Files a builder added to its task. Allowed, and said aloud so the lead sees where two tasks may meet. */
export const widened = (d) => d.changed.map((c) => c.path).filter((p) => outside(d, p) && !any(LISTED_ONLY, p));

/**
 * @param {{ changed: {path:string, added:string[]}[], tracked: string[], drawn: Set<string>, commits: {sha:string, author:string, message:string, files:string[]}[],
 *           migrations: {path:string, before:string|null, after:string|null}[], todo: {before:string[]|null, now:string[]}, own?: Set<string>, others?: {id:string, files:string[]}[], task: {id:string, files:string[], owner?:boolean}|null, lane: boolean }} d
 * @returns {string[]} problems, empty when all is well
 */
export function problems(d) {
  const out = [];
  for (const p of d.tracked.filter((f) => any(NOT_TRACKED, f))) out.push(`${p}: may not be in a public repository`);
  // Our own drawings live in assets/exercises, each named in the manifest the generator writes. RepDB used to unpack there.
  for (const p of d.tracked.filter((f) => f.startsWith('assets/exercises/') && !d.drawn.has(f.slice(17)))) out.push(`${p}: not one of our own drawings (assets/exercises/manifest.json does not name it)`);
  for (const m of d.migrations) if (m.before !== null && frozenChanged(m.path, m.before, m.after)) out.push(`${m.path}: a shipped migration changed`);

  const grew = d.todo.now.filter((f) => d.todo.before && !d.todo.before.includes(f));
  if (grew.length) out.push(`docs/build/boundary-todo.json may only get shorter, and now also lists ${grew.join(', ')}`);

  for (const c of d.commits) {
    const id = c.sha.slice(0, 7);
    if (/claude|anthropic/i.test(c.author) || /co-authored-by:[^\n]*(claude|anthropic)|generated with .{0,3}claude/i.test(c.message)) out.push(`${id}: commits are the owner's alone, with no Claude author or co-author line`);
    const tests = c.files.filter((f) => any(ACCEPTANCE_FILES, f));
    const rest = c.files.filter((f) => !any(ACCEPTANCE_FILES, f) && !any(FREE, f));
    if (tests.length && rest.length) out.push(`${id}: changes acceptance tests and ${rest[0]} together. They are written apart, by different agents`);
  }

  for (const { path, added } of d.changed) {
    if (own(d, path) && !d.task?.owner && isRuleFile(path)) out.push(`${path}: a rule file changed in a normal task`);
    if (outside(d, path) && any(LISTED_ONLY, path)) out.push(`${path}: not in the files of ${d.task.id}`);
    if (own(d, path) && !d.task?.owner && LEAD_ONLY.includes(path)) out.push(`${path}: only the lead session changes it`);
    const busy = outside(d, path) && d.others?.find((t) => any(t.files, path));
    if (busy) out.push(`${path}: belongs to ${busy.id}, which is under way`);
    for (const line of added) {
      if (SECRETS.test(line)) out.push(`${path}: looks like a key or secret`);
      if (!CODE.test(path)) continue;
      const rules = TEST.test(path) ? LINES.slice(0, 4) : [...LINES, ...WORDS];
      for (const [re, why] of rules) if (re.test(line)) out.push(`${path}: ${why}: ${line.trim().slice(0, 90)}`);
    }
  }
  return [...new Set(out)];
}

/** The file names a picture manifest stands for. */
export function drawings(manifest) {
  const names = Object.entries(manifest ? JSON.parse(manifest) : {}).flatMap(([id, m]) => [...m.poses, 'thumb'].map((k) => `${id}-${k}.webp`));
  return new Set(['manifest.json', ...names]);
}

function addedLines(diff) {
  const files = [];
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) files.push({ path: line.slice(4).replace(/^b\//, ''), added: [] });
    else if (line.startsWith('+') && files.length) files.at(-1).added.push(line.slice(1));
  }
  return files;
}

/** Lane branches are named after their task: build/s3-02. */
const taskId = (root, branch) => /^build\/([su]\d-\d{2})\b/i.exec(branch)?.[1]?.toUpperCase() ?? currentTask(root)?.id;
const planAt = (root, commit) => JSON.parse(git(root, 'show', `${commit}:docs/tasks.json`) ?? '{"tasks":[]}').tasks;

/**
 * Commits this branch started from that were checked already: where it left the lead's branch, a candidate, or the
 * branch of a passed task under it. Not one that shipped long ago, or going back to an old rule would look like
 * nothing. Not HEAD itself either, on a task's branch: then its own work has been put there.
 * @param {string} shipped where this branch left the release branch
 */
export function startedFrom(root, shipped, id, branch) {
  const all = (git(root, 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin/claude', 'refs/remotes/origin/build') ?? '').split('\n');
  const head = /^build\/[su]\d-\d{2}\b/i.test(branch) && git(root, 'rev-parse', 'HEAD')?.trim();
  const left = (refs) =>
    refs.map((r) => git(root, 'merge-base', r, 'HEAD')?.trim()).filter((c) => c && c !== head && git(root, 'merge-base', '--is-ancestor', c, shipped) === null);
  const lead = [...new Set(left(all.filter((r) => /^refs\/remotes\/origin\/(claude\/|build\/cand-)/.test(r))))];
  // The plan is read where the lead wrote it, never from this branch, which could give itself more than it was given.
  const newest = lead.sort((a, b) => Number(git(root, 'rev-list', '--count', b)) - Number(git(root, 'rev-list', '--count', a)))[0] ?? shipped;
  const tasks = planAt(root, newest);
  const before = ancestors(tasks).get(id) ?? new Set();
  const under = tasks.filter((t) => before.has(t.id) && t.status === 'passed').map((t) => `refs/remotes/origin/build/${t.id.toLowerCase()}`);
  return { from: [...new Set([...lead, ...left(under)])], tasks };
}

export function collect(root) {
  const branch = process.env.GITHUB_REF_NAME || git(root, 'branch', '--show-current')?.trim() || '';
  const from = git(root, 'merge-base', baseRef(root), 'HEAD')?.trim();
  if (!from) throw new Error('Cannot find where this branch left the release branch. Fetch build/r1 first.');
  const names = (git(root, 'diff', '--name-only', '--no-renames', from) ?? '').split('\n').filter(Boolean);
  const untracked = (git(root, 'ls-files', '--others', '--exclude-standard') ?? '').split('\n').filter(Boolean);
  const read = (p) => {
    try {
      return readFileSync(`${root}/${p}`, 'utf8');
    } catch {
      return null;
    }
  };
  const diffed = addedLines(git(root, 'diff', '--unified=0', '--no-color', '--no-renames', '--no-ext-diff', from) ?? '');
  const known = new Map(diffed.map((f) => [f.path, f]));
  const changed = [
    ...names.map((path) => known.get(path) ?? { path, added: [] }),
    ...untracked.map((path) => ({ path, added: CODE.test(path) ? (read(path) ?? '').split('\n') : [] })),
  ];
  const log = git(root, 'log', '--no-merges', '--format=%x01%H%x02%an <%ae>%x02%B%x02', '--name-only', `${from}..HEAD`) ?? '';
  const commits = log.split('\x01').filter(Boolean).map((block) => {
    const [sha, author, message, files] = block.split('\x02');
    return { sha, author, message, files: files.split('\n').filter(Boolean) };
  });
  const id = taskId(root, branch);
  const start = startedFrom(root, from, id, branch);
  const task = start.tasks.find((t) => t.id === id) ?? null;
  if (id && !task) throw new Error(`${id} is not in the plan on the lead's branch. Push the plan first.`);
  // What this branch changed itself, by content: it differs from every place it can have come from.
  const own = start.from.reduce((left, c) => {
    const differs = new Set((git(root, 'diff', '--name-only', '--no-renames', c) ?? '').split('\n'));
    return left.filter((p) => differs.has(p));
  }, names);
  const list = (text) => (text ? JSON.parse(text) : null);
  const TODO = 'docs/build/boundary-todo.json';
  return {
    changed,
    commits,
    tracked: (git(root, 'ls-files') ?? '').split('\n'),
    drawn: drawings(read('assets/exercises/manifest.json')),
    migrations: names.filter(isMigration).map((path) => ({ path, before: git(root, 'show', `${from}:${path}`), after: read(path) })),
    todo: { before: list(git(root, 'show', `${from}:${TODO}`)), now: list(read(TODO)) ?? [] },
    task,
    own: new Set([...own, ...untracked]),
    others: start.tasks.filter((t) => t.status === 'doing' && t.id !== task?.id),
    lane: task !== null && !/^build\/(r1$|cand-)/.test(branch),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const seen = collect(rootOf(process.cwd()));
  const found = problems(seen);
  if (widened(seen).length) console.log(`Not foreseen in ${seen.task.id}, and changed: ${widened(seen).join(', ')}`);
  for (const p of found) console.error(p);
  console.log(found.length ? `${found.length} problem(s)` : 'Nothing in this change breaks a guardrail.');
  process.exit(found.length ? 1 : 0);
}
