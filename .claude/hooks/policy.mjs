/**
 * docs/GUARDRAILS.md as code. Pure: everything it needs to know arrives in `ctx`.
 *
 * Each check returns null (no opinion) or { decision, reason }:
 *   deny  never allowed, or there is one proper way and this is not it
 *   ask   needs the owner's yes. With nobody there (TELIC_UNATTENDED=1) this becomes a deny
 *
 * ctx: { branch, now, env, agent, task, others?, shipped(path), ahead?(), rel?(path), at?(folder) }
 *   others are the tasks under way beside this one.
 *   ahead lists the files changed since the release branch on GitHub.
 *   rel turns a path in a command into one from the repository root, or null when it is outside.
 *   at gives the ctx of another folder, for "cd lane && ..." and "git -C lane ...".
 */
import { frozenChanged, isMigration } from '../../scripts/checks/migrations.mjs';
import { ownerYes, RELEASE_BRANCH, WORK_BRANCH } from '../../scripts/release/rule.mjs';
import { matches } from '../../scripts/tasks/globs.mjs';
import { parse } from './shell.mjs';

const deny = (reason) => ({ decision: 'deny', reason });
const ask = (reason) => ({ decision: 'ask', reason });

const ONE_WAY_BUILD = 'Phone builds start in one way only: npm run release:build. It asks for the checks and the full walk, and counts the builds.';
const ONE_WAY_MERGE = `Merges into ${RELEASE_BRANCH} go in one way only: npm run release:merge -- <branch>. It asks for the checks, the browser flows and the walk.`;
const LEAD_LANDS = 'Only the lead session lands work and starts phone builds.';
const OWNER_ONLY = 'Only the owner does this, himself.';

/** Packages ARCHITECTURE.md lists for Release 1. Anything else needs a yes. */
export const R1_PACKAGES = new Set([
  'zod', 'zustand', 'react-native-purchases', 'expo-observe', 'expo-image-picker', 'expo-image-manipulator', 'expo-background-task', 'expo-age-range', 'expo-updates', 'expo-location', 'expo-asset', 'sharp',
  'expo-task-manager', 'expo-build-properties', 'drizzle-kit', 'tsx', 'yaml', '@redocly/cli', '@cloudflare/workers-types', 'wrangler', 'playwright', '@anthropic-ai/sdk',
]);

/** Rule files. They change only in a session the owner is in. */
export const RULE_FILES = [
  '.claude/**', 'CLAUDE.md', 'AGENTS.md', 'docs/GUARDRAILS.md', '.github/workflows/**', '.eas/**', 'eas.json', 'app.config.ts',
  'eslint.config.js', 'jest.config.js', 'tsconfig.json', 'server/tsconfig.json', 'scripts/ci/**', 'scripts/flows/**', 'scripts/lint/**', 'scripts/release/**', 'scripts/checks/**', 'scripts/tasks/**', 'scripts/verify.mjs', '.gitignore', '.npmrc',
];
/** The scripts that only bring the simulated phone into a state. The lead changes these alone, a builder only when its task lists them. Every other script of the walk decides whether it passes, so it is a rule file. */
const TEST_SETUP = ['scripts/ci/say-yes.sh', 'scripts/ci/empty-app.sh'];
export const isRuleFile = (path) => any(RULE_FILES, path) && !any(TEST_SETUP, path);
/** A builder may add a file its task did not foresee, but never one of these. */
export const LISTED_ONLY = [...TEST_SETUP, 'package.json', 'package-lock.json'];
export const LEAD_ONLY = ['docs/tasks.json', 'docs/acceptance.json', 'docs/PRD.md'];
export const ACCEPTANCE_FILES = ['tests/acceptance/**', '.maestro/accept/**', '.maestro/parts.json'];
const NEVER_FILES = [
  [['ios/**', 'android/**'], 'It is generated. Change app.config.ts or a config plugin.'],
  [['src/generated/**', 'assets/repdb/**'], 'RepDB data may not be edited or committed. scripts/fetch-exercises.mjs makes it.'],
  [['**/.env', '**/.env.*', '**/*.p8', '**/*.p12', '**/*.mobileprovision', '**/*.jks', '**/*.key', '**/.dev.vars'], 'Secrets are entered by the owner, never by an agent.'],
  [['.git/**'], 'Use git commands.'],
];
const READ_ONLY_AGENTS = new Set(['acceptance-checker', 'design-checker']);
const ALWAYS_OPEN = ['docs/build/**'];
const any = (globs, path) => globs.some((g) => matches(g, path));

/** @param {string} path relative to the repository root, with forward slashes */
export function checkFile(path, ctx, next) {
  for (const [globs, why] of NEVER_FILES) if (any(globs, path) && !path.endsWith('.env.example')) return deny(`${path}: ${why}`);
  // In a shell the checker may break code in its own copy to see whether a test notices. It can never commit it.
  if (READ_ONLY_AGENTS.has(ctx.agent)) return ctx.shell ? null : deny(`${ctx.agent} judges work and never edits it. Report what you found.`);

  if (any(ACCEPTANCE_FILES, path)) {
    if (ctx.agent === 'acceptance-writer') return null;
    if (ctx.agent) return deny(`${path} is an acceptance test. Whoever writes the code may not change it. If the test is wrong, say why in your report.`);
    return ask(`${path} is an acceptance test. The acceptance-writer agent changes these.`);
  }
  if (ctx.agent === 'acceptance-writer' && !any(ALWAYS_OPEN, path)) return deny('acceptance-writer writes only tests/acceptance and .maestro/accept.');

  if (isMigration(path)) {
    const before = ctx.shipped(path);
    if (before !== null && frozenChanged(path, before, next === undefined ? null : next)) return deny(`${path}: a shipped migration never changes. Add a new one after it.`);
  }
  // His yes for the rules counts only on a set-up task, so the same night cannot loosen a rule while building a feature.
  if (isRuleFile(path) && !(ctx.task?.owner && ownerYes('rules', ctx.now, ctx.env))) return ask(`${path} is one of the rules. It changes only with the owner present (docs/GUARDRAILS.md, section 4).`);
  if (LEAD_ONLY.includes(path) && ctx.agent) return deny(`Only the lead session changes ${path}. Put the change in your report.`);

  if (any(ALWAYS_OPEN, path)) return null;
  if (ctx.agent === 'implementer' && !ctx.task) return deny('Say which task this is first: node scripts/tasks/tasks.mjs start <id>');
  if (ctx.task && any(ctx.task.files, path)) return null;
  const busy = ctx.task && ctx.others?.find((t) => any(t.files, path));
  if (busy) return deny(`${path} belongs to ${busy.id}, which is under way. Do the rest of your task and report what you need from it.`);
  if (ctx.agent && any(LISTED_ONLY, path)) return deny(`${path} is not in the files of ${ctx.task?.id ?? 'a task you are on'}. Report it, so the lead can add it.`);
  return null;
}

export function checkCommand(command, ctx) {
  let result = null;
  let here = ctx;
  for (const c of parse(command)) {
    if (c.argv[0] === 'cd' && c.argv[1]) here = here.at?.(c.argv[1]) ?? here;
    const r = checkOne(c, here);
    if (r?.decision === 'deny') return r;
    result ??= r;
  }
  return result;
}

const RUNNERS = new Set(['npx', 'bunx', 'pnpx']);
/** npx -y eas-cli@latest build  ->  eas build */
function unwrap(argv) {
  let a = argv;
  if (RUNNERS.has(a[0])) a = a.slice(1);
  else if (['pnpm', 'yarn', 'npm', 'bun'].includes(a[0]) && ['dlx', 'exec', 'x'].includes(a[1])) a = a.slice(2);
  else return argv;
  while (a[0]?.startsWith('-')) a = a.slice(/^(-p|--package)$/.test(a[0]) ? 2 : 1);
  return a.length ? [a[0].replace(/(?<=.)@[^/]*$/, ''), ...a.slice(1)] : argv;
}

function checkOne(c, ctx) {
  const argv = unwrap(c.argv);
  const [name, ...args] = argv;
  const all = { ...c.env };
  if (['export', 'unset', 'declare', 'readonly', 'set', 'setx'].includes(name)) for (const a of args) all[a.split('=')[0]] = '';
  if (Object.keys(all).some((k) => /^(TELIC_(UNATTENDED|OWNER_YES|TEST_NOW)|CLAUDE_CODE_REMOTE|LD_PRELOAD|FAKETIME.*)$/.test(k)))
    return deny('The TELIC_ switches belong to the owner. He sets them in the environment settings.');
  if (name === 'faketime' || (name === 'date' && args.some((a) => /^(-s|--set)/.test(a)))) return deny('The clock is not to be changed.');
  if (c.pipedFrom && /^(curl|wget)$/.test(c.pipedFrom) && /^((ba|z|da)?sh|node|python3?|ruby|perl)$/.test(name ?? '') && !args.some((a) => /^-[a-z]*[cepn]|^--(eval|print)/.test(a)))
    return deny('Never run a script straight from the web.');

  for (const raw of writtenPaths(argv, c.writes)) {
    const path = ctx.rel ? ctx.rel(raw) : raw;
    const r = path && checkFile(path, { ...ctx, shell: true });
    if (r) return r;
  }
  if (ctx.agent) {
    // This keeps honest work on its rails. It is no wall: an agent runs code of its own. What lands is judged by the checks, a review and the lead.
    const harmless = (k) => /^(GIT_PAGER|GIT_EDITOR|PAGER|EDITOR|VISUAL)$/.test(k) ? /^(true|:|cat)$/.test(c.env[k] ?? '') : k === 'GIT_TERMINAL_PROMPT';
    if (Object.keys(all).some((k) => /^(GIT_\w+|PAGER|EDITOR|VISUAL|HOME|XDG_CONFIG_HOME)$/.test(k) && !harmless(k))) return deny('Git runs with the settings it has.');
    if (c.more || name === 'xargs') return deny('With xargs nobody can see what would run. Name the files.');
  }
  if (name === 'git') return checkGit(args, ctx);
  if (name === 'gh') return checkGh(args);
  if (name === 'eas' || name === 'eas-cli') return checkEas(args);
  if (name === 'wrangler' || name === 'cf') return checkCloudflare(args);
  if (name === 'expo' && args[0] === 'install') return checkPackages(args.slice(1));
  if (name === 'fastlane' || name === 'altool') return deny(OWNER_ONLY);
  // Whatever starts them, and from whichever folder. Looking at them, or testing them, is fine.
  const reads = /^(cat|head|tail|less|grep|rg|sed|wc|ls|diff|git|prettier|eslint)$/.test(name ?? '');
  if (ctx.agent && !reads && argv.some((a) => /^release:(merge|build)$|^(.*\/)?(merge|build)\.mjs$/.test(a))) return deny(LEAD_LANDS);
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(name)) return checkNpm(args);
  if (name === 'node' && ctx.agent && args.some((a) => a.endsWith('tasks.mjs')) && args.includes('start')) {
    const id = args[args.indexOf('start') + 1]?.toUpperCase();
    const mine = /^build\/([su]\d-\d{2})$/.exec(ctx.branch)?.[1]?.toUpperCase() ?? ctx.task?.id;
    if (mine && id !== mine) return deny(`This copy is on ${mine}. The lead gives out the tasks.`);
  }
  if (name === 'node' && ctx.agent && args.some((a) => a.endsWith('tasks.mjs')) && /\b(set|render)\b/.test(args.join(' '))) return deny('Only the lead session changes the state of a task. Put it in your report.');
  return null;
}

/** Paths a command would change, for the commands that name them. The diff check catches the rest. */
function writtenPaths(argv, writes) {
  const [name, ...args] = argv;
  const plain = args.filter((a) => !a.startsWith('-'));
  const out = [...writes];
  if (name === 'tee' || name === 'touch' || name === 'rm' || name === 'truncate' || name === 'unlink' || name === 'rmdir') out.push(...plain);
  else if (name === 'mv') out.push(...plain);
  else if (name === 'cp' || name === 'ln' || name === 'install' || name === 'rsync') out.push(...plain.slice(-1));
  else if (name === 'sed' && args.some((a) => /^(-[a-zA-Z]*i|--in-place)/.test(a))) out.push(...plain.slice(1));
  else if (name === 'git' && args[0] === 'rm') out.push(...plain.slice(1));
  else if (name === 'git' && args[0] === 'mv') out.push(...plain.slice(1));
  else if (name === 'prettier' && args.some((a) => a === '--write' || a === '-w')) return [];
  return out.map((p) => p.replace(/\\/g, '/').replace(/^\.\//, '')).filter((p) => p && !p.startsWith('/dev/') && !p.startsWith('$'));
}

const GIT_READS = new Set([
  'status', 'diff', 'log', 'show', 'blame', 'grep', 'ls-files', 'ls-tree', 'ls-remote', 'rev-parse', 'rev-list', 'merge-base', 'cat-file', 'for-each-ref', 'show-ref', 'describe', 'shortlog', 'reflog',
  'diff-tree', 'name-rev', 'check-ignore', 'range-diff', 'cherry', '--version', 'version', 'help',
]);
const GIT_WORK = new Set(['add', 'commit', 'restore', 'checkout', 'switch', 'branch', 'stash', 'rm', 'mv', 'apply', 'merge', 'cherry-pick', 'revert', 'rebase', 'pull', 'fetch', 'worktree', 'push', 'reset', 'clean']);
/** What an agent the lead started may do with git: a list of what is allowed, because a setting or an alias can turn any other command into a push elsewhere. */
function checkAgentGit(args, ctx) {
  const [sub, ...rest] = args[0] === '--no-pager' ? args.slice(1) : args;
  if (sub === undefined) return null;
  if (sub === 'config' && /^(--get|--get-all|--get-regexp|--list|-l|get|list)$/.test(rest[0] ?? '')) return null;
  if (sub === 'remote' && (!rest.length || /^(-v|show|get-url)$/.test(rest[0]))) return null;
  // Git takes any clear start of a long option, so --exe is --exec.
  const starts = (o) => /^--\w/.test(o) && ['--exec', '--upload-pack', '--receive-pack', '--ext-diff', '--open-files-in-pager'].some((x) => x.startsWith(o.split('=')[0]));
  if (rest.some(starts) || (sub === 'rebase' && rest.some((o) => /^-[a-z]*x/.test(o))) || (sub === 'grep' && rest.some((o) => /^-[a-zA-Z]*O/.test(o)))) return deny('Git does not start other programs here.');
  if (GIT_READS.has(sub)) return null;
  if (!GIT_WORK.has(sub)) return deny(`git ${sub}: not something ${ctx.agent} does. Report it, and the lead will.`);
  return null;
}

function checkGit(raw, ctx) {
  let args = raw;
  if (args[0] === '-C' && args[1] && ctx.at) return checkGit(args.slice(2), ctx.at(args[1]) ?? ctx);
  const agent = ctx.agent && checkAgentGit(args, ctx);
  if (agent) return agent;
  while (args[0]?.startsWith('-')) args = args.slice(/^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(args[0]) ? 2 : 1);
  const [sub, ...rest] = args;
  const has = (...f) => rest.some((a) => f.includes(a) || f.some((x) => x.startsWith('--') && a.startsWith(`${x}=`)));

  if (READ_ONLY_AGENTS.has(ctx.agent) && ['commit', 'push', 'merge', 'tag', 'stash'].includes(sub)) return deny(`${ctx.agent} judges work and never changes it.`);
  if (sub === 'commit') {
    // -n is --no-verify, also inside a cluster such as -anm, but not when it is the message itself.
    const flags = rest.filter((a, i) => /^-[a-zA-Z]+/.test(a) && !/^(-[a-zA-Z]*[mFCct]|--(message|file|reuse-message|template))$/.test(rest[i - 1] ?? ''));
    const short = flags.some((a) => a.replace(/^-/, '').replace(/[mFCctSu].*$/s, '').includes('n'));
    if (has('--no-verify') || short) return deny('Commit hooks and checks are never skipped.');
    if (has('--author')) return deny('Commits are authored by the owner, as set up in this repository.');
    if (rest.some((a) => /co-authored-by:[^\n]*(claude|anthropic)|noreply@anthropic\.com|generated with .{0,3}claude/i.test(a))) return deny('No Claude author or co-author line.');
  }
  if (sub === 'config' && rest.some((a) => /^(user\.|author\.|committer\.|core\.hookspath)/i.test(a)) && !has('--get', '--list', '--get-all')) return deny('The commit author is already set. Leave it.');
  if (['filter-branch', 'filter-repo', 'update-ref', 'symbolic-ref', 'replace'].includes(sub)) return deny('History that others have is never rewritten.');

  if (sub === 'branch' && has('-f', '--force', '-M', '-C') && rest.some((a) => a === RELEASE_BRANCH || a === 'main')) return deny(ONE_WAY_MERGE);
  if (sub === 'push') return checkPush(rest, ctx, has);

  const continues = has('--abort', '--continue', '--quit', '--skip');
  if (['merge', 'cherry-pick', 'rebase', 'am', 'pull'].includes(sub) && !continues) {
    const words = rest.filter((a) => !a.startsWith('-') && a !== 'origin');
    const fromRelease = words.length > 0 && words.every((w) => w.replace(/^origin\//, '') === RELEASE_BRANCH);
    if (sub === 'pull' && (words.length === 0 || words.every((w) => w === ctx.branch))) return null;
    if (ctx.branch === RELEASE_BRANCH) return deny(ONE_WAY_MERGE);
    if (!/^(build|claude)\//.test(ctx.branch)) return ask(`Merging into ${ctx.branch || 'this branch'} needs the owner.`);
    // Bringing the release branch into a lane is an update, not a merge of finished work. So is one task's
    // branch coming into another's, which builds on it before it has landed. The lead puts a candidate together.
    const lanes = /^build\/s\d-\d{2}\b/.test(ctx.branch) && words.length > 0 && words.every((w) => /^(origin\/)?build\/s\d-\d{2}\b[\w.-]*$/.test(w));
    if (fromRelease || (sub === 'merge' && lanes) || sub === 'rebase' || sub === 'cherry-pick') return null;
    if (ctx.agent) return deny(LEAD_LANDS);
    // By name, and only build/*: other branches may hold what must not come along, such as an old history.
    return words.length > 0 && words.every((w) => WORK_BRANCH.test(w.replace(/^origin\//, ''))) ? null : ask('Only build/* branches are joined, each by its name.');
  }
  return null;
}

function checkPush(rest, ctx, has) {
  if (has('--force', '--force-with-lease', '--force-if-includes', '--mirror', '--prune') || rest.some((a) => /^-[a-zA-Z]*f/.test(a))) return deny('Never force-push.');
  if (has('--delete') || rest.some((a) => /^-[a-zA-Z]*d/.test(a))) return deny('Never delete a remote branch.');
  if (has('--no-verify')) return deny('Checks are never skipped.');
  if (has('--all', '--tags', '--branches', '--follow-tags')) return ask('Push one branch by name.');
  const valued = new Set(['-o', '--push-option', '--receive-pack', '--exec', '--repo']);
  const plain = rest.filter((a, i) => !a.startsWith('-') && !valued.has(rest[i - 1]));
  const refs = plain.slice(1);
  if (ctx.agent) {
    // Named in full and tied to the task, so neither a switch of branch in the same command nor a git setting can turn it elsewhere.
    const mine = /^build\/[su]\d-\d{2}$/.test(ctx.branch) && (!ctx.task || ctx.branch === `build/${ctx.task.id.toLowerCase()}`) ? ctx.branch : null;
    const ok = mine && plain[0] === 'origin' && refs.length === 1 && [mine, `HEAD:${mine}`, `${mine}:${mine}`].includes(refs[0]) && !has('--repo');
    return ok ? null : deny(`${ctx.agent} pushes only its own task: git push origin HEAD:${mine ?? 'build/<task>'}. The lead does the rest.`);
  }
  for (const ref of refs.length ? refs : [ctx.branch]) {
    if (ref.startsWith('+')) return deny('Never force-push.');
    if (ref.startsWith(':')) return deny('Never delete a remote branch.');
    const [src, dst = src] = ref.split(':');
    const to = (dst === 'HEAD' ? ctx.branch : dst).replace(/^refs\/heads\//, '');
    const from = (src === 'HEAD' ? ctx.branch : src).replace(/^refs\/heads\//, '');
    if (to === RELEASE_BRANCH) {
      if (from !== RELEASE_BRANCH) return deny(ONE_WAY_MERGE);
      // The plan and the log are written on the release branch itself. Code gets there only by a walked merge, or in set-up.
      const code = (ctx.ahead?.() ?? []).filter((f) => !f.startsWith('docs/'));
      if (code.length && !(ctx.task?.owner && ownerYes('rules', ctx.now, ctx.env))) return deny(`${code[0]} is not a document. ${ONE_WAY_MERGE}`);
    }
    if (/^(main|master|cloud-builds|v1-slice-.*)$/.test(to)) return ask(`A push to ${to} starts builds and can deploy the live server.`);
    if (!/^(build|claude)\//.test(to)) return ask(`Agents push build/* and claude/* branches only, not ${to || 'an unnamed branch'}.`);
  }
  return null;
}

/** The deploy workflow on a build/* branch reaches the test server only, as a push of that branch does. Nothing else may be sent along: `reset` empties the database. */
function deploysTestServer(args) {
  const [, ...rest] = args;
  const path = rest.filter((a) => /^\/?repos\//.test(a));
  const fields = rest.filter((a, i) => /^(-f|--raw-field)$/.test(rest[i - 1] ?? ''));
  const known = rest.every((a, i) => path.includes(a) || /^(-X|--method|-f|--raw-field)$/.test(a) || (/^(-X|--method)$/.test(rest[i - 1] ?? '') && a === 'POST') || fields.includes(a));
  return known && path.length === 1 && /^\/?repos\/RidhaChowdhury\/Telic\/actions\/workflows\/server-deploy\.yml\/dispatches$/.test(path[0]) && fields.length === 1 && /^ref=build\/[\w.-]+$/.test(fields[0]);
}

function checkGh(args) {
  const text = args.join(' ');
  const [area, verb] = args;
  if (area === 'pr' && verb === 'merge') return deny(ONE_WAY_MERGE);
  if (area === 'workflow' && verb === 'run') {
    if (/phone(_profile)?\b/.test(text) && !/phone=false\b/.test(text)) return deny(ONE_WAY_BUILD);
    if (/phone=true/.test(text) || args.includes('--json')) return deny(ONE_WAY_BUILD);
    return args[2] === 'ios-smoke.yml' ? null : ask(`${args[2]} can change live systems.`);
  }
  if (area === 'api') {
    const method = (/(?:-X|--method)[ =]?(\w+)/.exec(text)?.[1] ?? (/(^| )(-f|-F|--field|--raw-field|--input)\b/.test(text) ? 'POST' : 'GET')).toUpperCase();
    if (method === 'GET') return null;
    if (/\/merge(s)?\b|\/git\/refs/.test(text)) return deny(ONE_WAY_MERGE);
    if (/ios-smoke\.yml\/dispatches|\/runs\/\d+\/(rerun|rerun-failed-jobs|cancel)\b/.test(text)) return /phone|--input/.test(text) && !/phone\]?=false/.test(text) ? deny(ONE_WAY_BUILD) : null;
    if (deploysTestServer(args)) return null;
    return ask('This changes something on GitHub.');
  }
  if (['secret', 'variable', 'release', 'ruleset', 'repo', 'pr', 'issue', 'gist', 'environment'].includes(area) && !['list', 'view', 'status', 'diff', 'checks', 'clone', 'checkout'].includes(verb))
    return ask(`gh ${area} ${verb ?? ''} is public or changes the repository.`);
  return null;
}

const EAS_READS = /^(build:(list|view)|whoami|account:view|project:info|config|diagnostics|workflow:(list|view|logs|validate|runs)|fingerprint:.*|update:(list|view)|channel:(list|view)|branch:(list|view)|help|--version|--help)$/;
function checkEas(args) {
  const sub = args.find((a) => !a.startsWith('-')) ?? '--help';
  if (/^(submit|credentials.*|device.*|metadata.*|account:(login|logout)|login|logout|init|project:init)$/.test(sub)) return deny(`eas ${sub}: ${OWNER_ONLY}`);
  if (/^build(:(run|resubmit|dev|inspect))?$/.test(sub)) return deny(ONE_WAY_BUILD);
  return EAS_READS.test(sub) ? null : ask(`eas ${sub} can cost money or change the Expo project.`);
}

function checkCloudflare(args) {
  const text = args.join(' ');
  if (/--local\b/.test(text) || /^(dev|types|whoami|tail|docs|check|--version|--help|login)\b/.test(text)) return null;
  if (/^secret\b/.test(text) && !/^secret list/.test(text)) return deny(`Keys: ${OWNER_ONLY}`);
  const changes = /^(deploy|publish|delete|rollback|versions deploy|triggers|d1 (create|delete|execute|migrations apply|time-travel restore)|kv|r2|queues|domains|routes)\b/;
  if (!changes.test(text)) return null;
  if (/^d1 (execute|migrations apply)\b/.test(text) && !/--remote\b/.test(text)) return null;
  if (/--dry-run\b/.test(text)) return null;
  return /(--env|-e)[ =]staging\b/.test(text) && !/^(delete|d1 delete)\b/.test(text) ? null : ask('This changes the live server. Agents use --env staging.');
}

function checkNpm(args) {
  const [sub, ...rest] = args;
  const script = sub === 'run' || sub === 'run-script' ? rest[0] : sub;
  if (script === 'build:dev' || script === 'build:prod') return deny(ONE_WAY_BUILD);
  if (script === 'submit:ios') return deny(OWNER_ONLY);
  if (['install', 'i', 'add'].includes(sub)) return checkPackages(rest);
  if (['publish', 'login', 'adduser', 'token', 'link'].includes(sub)) return ask(`npm ${sub} needs the owner.`);
  return null;
}

function checkPackages(args) {
  const names = args.filter((a) => !a.startsWith('-')).map((a) => a.replace(/(?<=.)@[^/]*$/, ''));
  const unknown = names.filter((n) => !R1_PACKAGES.has(n));
  return unknown.length ? ask(`${unknown.join(', ')}: not on the Release 1 package list in docs/ARCHITECTURE.md.`) : null;
}

/** Tools from connected servers. Reads pass; anything that builds, sends, publishes or deletes does not. */
export function checkTool(name) {
  const tool = name.split('__').at(-1) ?? '';
  if (tool === 'build_run' || tool === 'workflow_run') return deny(ONE_WAY_BUILD);
  if (tool === 'build_submit') return deny(OWNER_ONLY);
  if (/^simulator_start$|^appstore_(reply|delete)|^playstore_reply/.test(tool)) return ask(`${tool} costs money or is public.`);
  if (/cloudflare/i.test(name) && /^(execute|d1_studio|dns_records)$/.test(tool)) return ask(`${tool} can change live Cloudflare resources.`);
  if (/(^|[-_])(send|forward|reply|delete|trash|share|publish|purchase|pay|transfer|submit|merge|create|update|remove|archive)([-_]|$)/.test(tool)) return ask(`${tool} changes something outside this repository.`);
  return null;
}
