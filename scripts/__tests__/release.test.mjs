import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { flowFiles, leanParts, matrix, problems, readLean, readParts } from '../checks/parts.mjs';
import { checksMissing, checkSays, leanMissing, leanWalkParts, ofTheBranch, PHONE_BUILD, walkParts, walkPassed } from '../release/github.mjs';
import { iphoneSide, playedOnPhone, REACT_NATIVE } from '../release/iphone-side.mjs';
import { land, PROOF, startWalk, wrongPackages } from '../release/merge.mjs';
import { countBuilds, mayBuild, mayMerge } from '../release/rule.mjs';
import { HELP, tail, wrongArgs } from '../verify.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const at = (iso) => new Date(iso);
const IN = at('2027-01-05T09:00:00-06:00');
const build = (createdAt, platform = 'IOS', status = 'FINISHED') => ({ createdAt, platform, status });

test('the window is January 3 to 8 in Houston, not in UTC', () => {
  assert.equal(mayMerge(at('2027-01-03T05:59:59Z'), {}).ok, false);
  assert.equal(mayMerge(at('2027-01-03T06:00:00Z'), {}).ok, true);
  assert.equal(mayMerge(at('2027-01-09T05:59:59Z'), {}).ok, true);
  assert.equal(mayMerge(at('2027-01-09T06:00:00Z'), {}).ok, false);
  assert.equal(mayBuild(at('2027-01-09T06:00:00Z'), 0, {}).ok, false);
});

test('four builds, and not a fifth', () => {
  for (const n of [0, 1, 2, 3]) assert.equal(mayBuild(IN, n, {}).ok, true, String(n));
  for (const n of [4, 5, null, undefined, NaN]) assert.equal(mayBuild(IN, n, {}).ok, false, String(n));
  assert.equal(mayBuild(IN, 9, { TELIC_OWNER_YES: 'build:2027-01-05' }).ok, true);
  assert.equal(mayBuild(IN, 9, { TELIC_OWNER_YES: 'build:2027-01-04' }).ok, false);
  assert.equal(mayBuild(IN, 9, { TELIC_OWNER_YES: 'build:forever' }).ok, false);
});

test('every iPhone build since January 3 counts, also failed and cancelled ones', () => {
  const list = [build('2027-01-02T23:00:00-06:00'), build('2027-01-03T06:00:00.000Z'), build('2027-01-04T10:00:00Z', 'IOS', 'ERRORED'), build('2027-01-04T11:00:00Z', 'IOS', 'CANCELED'), build('2027-01-04T12:00:00Z', 'ANDROID')];
  assert.equal(countBuilds(list), 3);
  assert.equal(countBuilds([]), 0);
  for (const broken of [null, {}, 'x', [{}], [build('not a date')]]) assert.equal(countBuilds(broken), null);
});

test('the check GitHub runs refuses the fifth build and an unreadable list', () => {
  const dir = mkdtempSync(join(tmpdir(), 'budget-'));
  const run = (content) => {
    const file = join(dir, 'list.json');
    writeFileSync(file, content);
    const env = { ...process.env, TELIC_TEST_NOW: IN.toISOString() };
    delete env.TELIC_OWNER_YES;
    return spawnSync('node', [fileURLToPath(new URL('../release/build-budget.mjs', import.meta.url)), file], { encoding: 'utf8', env });
  };
  const n = (k) => JSON.stringify(Array.from({ length: k }, (_, i) => build(`2027-01-04T1${i}:00:00Z`)));
  assert.equal(run(n(3)).status, 0);
  assert.match(run(n(3)).stdout, /build 4 of 4/);
  assert.equal(run(n(4)).status, 1);
  assert.equal(run('not json').status, 1);
});

test('a walk counts only when every part passed in the end', () => {
  const job = (part, conclusion, completed_at) => ({ name: `walk (${part})`, conclusion, completed_at });
  const passed = (jobs) => walkPassed(jobs, ['start', 'workout', 'history']);
  const good = [job('start', 'success', '1'), job('workout', 'success', '1'), job('history', 'success', '1')];
  assert.equal(passed(good), true);
  assert.equal(passed(good.slice(1)), false);
  assert.equal(passed([...good, job('start', 'failure', '2')]), false);
  assert.equal(passed([job('start', 'cancelled', '0'), ...good]), true);
  assert.equal(passed([]), false);
});

test('a new part counts from its first flow, and none of the first three can be dropped', () => {
  const job = (part, conclusion) => ({ name: `walk (${part})`, conclusion, completed_at: '1' });
  const parts = [{ part: 'start', flows: ['a'] }, { part: 'daily', flows: ['b'] }, { part: 'coach', flows: [] }];
  assert.deepEqual(walkParts(parts), ['start', 'workout', 'history', 'daily']);
  const three = [job('start', 'success'), job('workout', 'success'), job('history', 'success')];
  assert.equal(walkPassed(three, walkParts(parts)), false);
  assert.equal(walkPassed([...three, job('daily', 'success')], walkParts(parts)), true);
});

test('a walk of a pull request does not count', () => {
  const runs = ['workflow_dispatch', 'pull_request', 'push', 'pull_request_target'].map((event) => ({ event }));
  assert.deepEqual(ofTheBranch(runs).map((r) => r.event), ['workflow_dispatch', 'push']);
});

const PARTS = [{ part: 'start', flows: ['a', 'accept/b'], health: 'required', offline: true }, { part: 'coach', flows: [] }];

test('every flow is on exactly one Mac', () => {
  const parts = PARTS;
  assert.deepEqual(problems(parts, ['a', 'accept/b']), []);
  assert.match(problems(parts, ['a', 'accept/b', 'c'])[0], /c is on no Mac/);
  assert.match(problems(parts, ['a'])[0], /does not exist/);
  assert.match(problems([...parts, { part: 'new', flows: ['a'] }], ['a', 'accept/b'])[0], /twice/);
  assert.match(problems([{ ...parts[0], flows: ['a; rm -rf x'] }], ['a; rm -rf x'])[0], /may hold/);
  assert.deepEqual(matrix(parts), { include: [{ part: 'start', flows: 'a accept/b', health: 'required', offline: true }] });
  assert.deepEqual(problems(readParts(), flowFiles()), []);
});

test('one Mac must prove Apple Health, and one must log without a server', () => {
  const files = ['a', 'accept/b'];
  assert.match(problems([{ ...PARTS[0], health: 'optional' }], files).join(), /prove Apple Health/);
  assert.match(problems([{ ...PARTS[0], health: 'requird' }], files).join(), /required or optional, not requird/);
  assert.match(problems([{ ...PARTS[0], offline: false }], files).join(), /server switched off/);
  // A part that runs nothing proves nothing.
  assert.match(problems([{ part: 'start', flows: files }, { part: 'coach', flows: [], health: 'required', offline: true }], files).join(), /Apple Health.*server switched off/);
});

test('a flow with another name or in another folder is not missed', () => {
  const root = mkdtempSync(join(tmpdir(), 'flows-'));
  for (const f of ['smoke.yml', 'food1-log.yml', 'offline/1-log.yml', 'offline/3-food.yml', 'accept/water.yaml', 'accept/deep/x.yml', 'sub/pick.yml', 'accept/sub/y.yml', 'fixtures/a.csv']) {
    mkdirSync(join(root, '.maestro', f, '..'), { recursive: true });
    writeFileSync(join(root, '.maestro', f), '');
  }
  assert.deepEqual(flowFiles(root), ['accept/deep/x', 'accept/water.yaml', 'food1-log', 'offline/3-food']);
});

test('verify runs nothing when it does not know an option, and says which it has', () => {
  const verify = (...args) => spawnSync('node', [join(ROOT, 'scripts/verify.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', timeout: 10_000 });
  const gates = /\b(pass|FAIL|LATER|MISSING)\b.*\d s/;
  for (const args of [['--fast'], ['--teir', 'fast'], ['fast'], ['--only=types'], ['--only'], ['--tier', '--list'], ['--tier', 'fast', 'types'], ['-h']]) {
    const r = verify(...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /Nothing was run[\s\S]*--tier[\s\S]*--only[\s\S]*--task[\s\S]*--list[\s\S]*--help/, args.join(' '));
    assert.doesNotMatch(r.stdout, gates);
  }
  const help = verify('--help');
  assert.equal(help.status, 0);
  assert.equal(help.stdout.trim(), HELP);
  assert.doesNotMatch(help.stdout, gates);
  // What the hooks, tasks.mjs and GitHub pass.
  for (const args of [[], ['--tier', 'fast'], ['--task', 'S0-14'], ['--only', 'types'], ['--list']]) assert.equal(wrongArgs(args), null);
});

// What GitHub says, made up.

const SHA = 'a'.repeat(40);
/** A run as GitHub's API gives it, with its jobs: [name, conclusion, try]. No conclusion means it is still going. */
const made = (id, over = {}, jobs = [['verify', 'success'], ['flows', 'success']]) => ({
  id, event: 'push', status: 'completed', conclusion: 'success', head_sha: SHA, head_branch: 'build/cand-9', ...over,
  jobs: jobs.map(([name, conclusion, run_attempt = 1]) => ({ name, conclusion, run_attempt, status: conclusion ? 'completed' : 'in_progress', completed_at: conclusion ? `2027-01-04T1${run_attempt}:00:00Z` : null })),
});
const says = (runs, name = 'verify') => checkSays(runs, name, { sha: SHA, branch: 'build/cand-9' }).state;

test('the checks count from a finished, green run of the push, on that very commit and branch', () => {
  assert.equal(says([made(1)]), 'passed');
  assert.equal(says([made(1)], 'flows'), 'passed');
  for (const [what, run] of [
    ['a pull request', made(1, { event: 'pull_request' })],
    ['started by hand', made(1, { event: 'workflow_dispatch' })],
    ['another commit', made(1, { head_sha: 'b'.repeat(40) })],
    ['another branch, where other rules hold', made(1, { head_branch: 'build/s3-01' })],
    ['cancelled', made(1, { conclusion: 'cancelled' }, [['verify', 'cancelled'], ['flows', 'cancelled']])],
    ['cancelled after the checks', made(1, { conclusion: 'cancelled' }, [['verify', 'success'], ['flows', 'cancelled']])],
    ['still going', made(1, { status: 'in_progress', conclusion: null }, [['verify', 'success'], ['flows', null]])],
    ['skipped', made(1, {}, [['verify', 'skipped']])],
    ['no such job', made(1, {}, [['flows', 'success'], ['lint', 'success']])],
  ])
    assert.equal(says([run]), 'unknown', what);
  assert.equal(says([]), 'unknown');
});

test('the newest try of the newest run is the one that counts', () => {
  const red = made(1, { conclusion: 'failure' }, [['verify', 'failure'], ['flows', 'success']]);
  assert.equal(says([red]), 'failed');
  assert.equal(says([made(1, {}, [['verify', 'failure', 1], ['verify', 'success', 2]])]), 'passed');
  assert.equal(says([made(1, { conclusion: 'failure' }, [['verify', 'success', 1], ['verify', 'failure', 2]])]), 'failed');
  assert.equal(says([made(1, { status: 'in_progress', conclusion: null }, [['verify', 'success', 1], ['verify', null, 2]])]), 'unknown');
  // One job failed, and the other is still going.
  assert.equal(says([made(1, { status: 'in_progress', conclusion: null }, [['verify', 'failure'], ['flows', null]])]), 'failed');
  assert.equal(says([made(2, { status: 'queued', conclusion: null }, []), made(1)]), 'unknown');
  assert.equal(says([made(2), red]), 'passed');
  assert.equal(says([red, made(3, { event: 'pull_request' }), made(2)]), 'passed');
});

test('a lean walk needs both Macs, and neither can be dropped from the list', () => {
  const both = [['lean walk (health)', 'success'], ['lean walk (phone)', 'success']];
  const jobs = (list) => made(1, {}, list).jobs;
  assert.deepEqual(leanWalkParts({ parts: [] }), ['health', 'phone']);
  assert.deepEqual(leanWalkParts({ parts: [{ part: 'phone' }, { part: 'third' }] }), ['health', 'phone', 'third']);
  assert.deepEqual(leanMissing(jobs(both)), []);
  assert.deepEqual(leanMissing(jobs(both.slice(1))), ['lean walk (health)']);
  assert.deepEqual(leanMissing(jobs([...both, ['lean walk (phone)', 'failure', 2]])), ['lean walk (phone)']);
  assert.deepEqual(leanMissing(jobs([['walk (health)', 'success'], ['walk (phone)', 'success']])).length, 2);
});

// What the iPhone side is.

const onPhone = playedOnPhone(ROOT);
/** Files that did not change, which a screen may use. */
const AROUND = {
  'src/state/health.ts': "export { save } from '@/native/health';",
  'src/data/pick/index.ts': "import * as Picker from 'expo-document-picker';",
  'src/state/far.ts': "import { save } from './health';",
  'src/state/types.ts': "import type { Camera } from 'expo-camera';\nexport type A = Camera;",
  'src/state/plain.ts': "import { useState } from 'react';\nimport { AppState } from 'react-native';",
};
const world = { files: ['src/data/x.ios.ts', 'src/ui/Map.tsx', 'src/ui/Map.ios.tsx', 'src/ui/Two.tsx', 'src/ui/Two.web.tsx', ...Object.keys(AROUND)], onPhone, read: (path) => AROUND[path] ?? null };
const need = (path, before = '', after = before) => iphoneSide([{ path, before, after }], world).length === 1;

test('a file is free of a walk only when a browser or a test proves it whole', () => {
  for (const p of [
    'docs/PRD.md', 'README.md', 'server/README.md', 'tests/acceptance/food/a.test.ts', 'src/data/__tests__/a.test.ts', 'src/native/a.test.ts', 'server/src/__tests__/a.ts', 'src/domain/food/day.ts',
    'src/ui/Row.tsx', 'src/ui/kit/Row.tsx', 'src/app/(tabs)/index.tsx', 'src/state/useWater.ts',
    'scripts/verify.mjs', 'scripts/looks/looks.mjs', 'scripts/tasks/tasks.mjs', 'scripts/flows/play.mjs', 'scripts/checks/diff.mjs', 'scripts/release/merge.mjs', '.maestro/accept/lift-doing.yml',
  ])
    assert.equal(need(p), false, p);
  for (const p of [
    'package.json', 'package-lock.json', 'app.config.ts', 'eas.json', '.eas/workflows/x.yml', 'plugins/a.js', 'targets/widget/a.swift', 'tsconfig.json', 'babel.config.js', 'metro.config.js', '.npmrc',
    'src/native/health.ts', 'src/data/api.ts', 'src/data/db/migrations.ts', 'src/contracts/food.ts', 'server/src/index.ts', 'server/wrangler.toml', 'server/migrations/0007_x.sql', 'assets/icon.png', 'assets/sounds/a.wav',
    'src/app/_layout.tsx', 'src/app/(tabs)/_layout.tsx', 'src/app/+native-intent.tsx', 'src/ui/a.ios.tsx', 'src/ui/a.native.ts', 'src/domain/a.ios.ts', 'src/ui/pic.png', 'src/new/thing.ts', 'something-new',
    '.maestro/smoke.yml', '.maestro/wk2-lockscreen.yml', '.maestro/offline/1-log.yml', '.maestro/offline/1-log.before.sh', '.maestro/fixtures/macrofactor-sample.csv', '.maestro/sub/finish.yml', '.maestro/config.yml', '.maestro/new.yaml',
    'scripts/ci/flow.sh', 'scripts/ci/lean-walk.json', 'scripts/checks/parts.mjs', 'scripts/flows/iphone-only.json', 'scripts/flows/iphone-only.mjs', 'scripts/fetch-exercises.mjs', 'scripts/release/build-budget.mjs', 'scripts/release/rule.mjs', 'scripts/new.mjs',
    '.github/workflows/ios-smoke.yml', '.claude/hooks/policy.mjs',
  ])
    assert.equal(need(p), true, p);
});

test('a screen needs a walk when it has code that a browser does not play', () => {
  const screen = 'src/ui/Row.tsx';
  for (const line of [
    "import { a } from '@/native/a';", "import { a } from '../native/a';", "const a = require('../../native/a');", "import * as native from '@/native';", "import { Platform } from 'react-native';", "if (process.env.EXPO_OS === 'ios') a();",
    "import { CameraView } from 'expo-camera';", "import * as Haptics from 'expo-haptics';", "const s = await import('expo-sharing');", "import 'something-new';", "function A() {\n  'widget';\n}",
    'const a = await import(`@/native/a`);', "import { CameraView } from /* x */ 'expo-camera';", "import { a } from '@/ui/../native/a';", "export { a } from '@/native/a';", "export * from 'expo-camera';", "import { type A, b } from 'expo-camera';", 'const a = require(name);',
  ]) {
    assert.equal(need(screen, '', line), true, line);
    // Taking it out changes the iPhone too.
    assert.equal(need(screen, line, ''), true, line);
  }
  for (const line of ["import type { CameraView } from 'expo-camera';", "import { type Alert, View } from 'react-native';", "export type { A } from '@/native/a';", "// import { a } from '@/native/a';", "import { useState } from 'react';", "import { View } from 'react-native';", "import { Row } from '@/ui/kit';", "import { a } from './a';", "import { Button } from 'tamagui';", "import { nativeName } from '@/domain/native-names';"])
    assert.equal(need(screen, line), false, line);
  // The iPhone has another file, or the browser does, also when that other file did not change.
  assert.equal(need('src/ui/Map.tsx'), true);
  assert.equal(need('src/ui/Two.tsx'), true);
  assert.equal(need('src/ui/Maps.tsx'), false);
});

test('from react-native itself, only what a browser really does is free of a walk', () => {
  const screen = 'src/ui/Row.tsx';
  for (const name of [
    'ActionSheetIOS', 'NativeModules', 'requireNativeComponent', 'TurboModuleRegistry', 'InputAccessoryView', 'DynamicColorIOS', 'PlatformColor', 'Settings', 'Vibration', 'Alert', 'Keyboard', 'KeyboardAvoidingView',
    'AppState', 'Linking', 'Share', 'AccessibilityInfo', 'RefreshControl', 'Switch', 'TextInput', 'Modal', 'StatusBar', 'SomethingNew',
  ])
    for (const line of ["import { View, NAME } from 'react-native';", 'import {\n  NAME as Other,\n} from "react-native";', "export { NAME } from 'react-native';"].map((l) => l.replace('NAME', name))) assert.equal(need(screen, '', line), true, line);
  for (const line of ["import * as RN from 'react-native';", "import RN from 'react-native';", "const { Alert } = require('react-native');", "export * from 'react-native';", "import X from 'react-native/Libraries/Alert/Alert';", "import { NativeTabs } from 'expo-router/unstable-native-tabs';", "import { NativeTabs } from 'expo-router/native-tabs';", "import { S } from 'expo-router/unstable-split-view';", "import x from 'expo-router/build/native-tabs/index';", "const all = require.context('../native');"]) assert.equal(need(screen, '', line), true, line);
  assert.equal(need(screen, '', "import { FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View as Box } from 'react-native';"), false);
  // Every name that is free is there in a browser too.
  const web = readFileSync(join(ROOT, 'node_modules/react-native-web/dist/index.js'), 'utf8');
  for (const name of REACT_NATIVE) assert.ok(web.includes('default as ' + name + ' }'), name);
});

test('a screen that reaches iPhone code through one other file needs a walk', () => {
  const screen = 'src/ui/Row.tsx';
  for (const line of ["import { save } from '@/state/health';", "import { save } from '../state/health';", "import { pick } from '@/data/pick';", "import { x } from '@/data/x';"]) {
    assert.equal(need(screen, line, line + '\nsave(2);'), true, line);
    assert.equal(need(screen, line, ''), true, line);
  }
  // One step and no further, and what that file takes from react-native is not asked (GUARDRAILS, section 3).
  for (const line of ["import { save } from '@/state/far';", "import { a } from '@/state/types';", "import { a } from '@/state/plain';", "import type { save } from '@/state/health';", "import { a } from '@/state/gone';"]) assert.equal(need(screen, '', line), false, line);
});

test('a flow the browser plays may come or go, and any other change to the Macs needs a walk', () => {
  const now = JSON.parse(readFileSync(join(ROOT, '.maestro/parts.json'), 'utf8'));
  const changed = (change) => {
    const next = structuredClone(now);
    change(next.parts);
    return need('.maestro/parts.json', JSON.stringify(now), JSON.stringify(next));
  };
  assert.equal(changed((p) => p.at(-1).flows.push('accept/food')), false);
  assert.equal(changed((p) => p[0].flows.unshift('accept/food')), false);
  assert.equal(changed((p) => (p[0].flows = p[0].flows.filter((f) => f !== 'wk1-program'))), false);
  assert.equal(changed((p) => (p[0].flows = p[0].flows.filter((f) => f !== 'wk1-import'))), true);
  assert.equal(changed((p) => p[0].flows.reverse()), true);
  assert.equal(changed((p) => p[1].flows.push(p[0].flows.pop())), true);
  assert.equal(changed((p) => (p[2].health = 'optional')), true);
  assert.equal(changed((p) => p.push({ part: 'sixth', flows: ['accept/food'] })), true);
  assert.equal(need('.maestro/parts.json', null, JSON.stringify(now)), true);
  assert.equal(need('.maestro/accept/food.yml', null, 'appId: x'), false);
});

test('no script the walk or the build runs is called free of a walk', () => {
  const seen = new Set();
  const follow = (path) => {
    if (seen.has(path) || !existsSync(join(ROOT, path))) return;
    seen.add(path);
    const text = readFileSync(join(ROOT, path), 'utf8');
    for (const [, name] of text.matchAll(/\b(scripts\/[\w./-]+\.(?:mjs|sh|json))\b/g)) if (!/^\s*(\*|\/\/|#)/.test(text.split('\n').find((l) => l.includes(name)))) follow(name);
    if (path.endsWith('.mjs')) for (const [, name] of text.matchAll(/from '(\.[^']+)'/g)) follow(join(dirname(path), name));
  };
  follow('.github/workflows/ios-smoke.yml');
  follow('scripts/fetch-exercises.mjs');
  assert.ok(seen.size > 8, [...seen].join());
  for (const path of seen) assert.equal(need(path), true, path);
});

// Landing, in a made-up repository with a made-up GitHub.

const IN_JAN = () => IN;
const SCRIPTS = { verify: 'node scripts/verify.mjs', flows: 'node scripts/flows/run.mjs' };
const pack = (over) => JSON.stringify({ name: 'telic', scripts: SCRIPTS, ...over });
function repository() {
  const dir = mkdtempSync(join(tmpdir(), 'land-'));
  const [origin, root] = [join(dir, 'origin.git'), join(dir, 'work')];
  execFileSync('git', ['init', '-q', '--bare', origin]);
  execFileSync('git', ['init', '-q', '-b', 'build/r1', root]);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  cpSync(join(ROOT, '.maestro'), join(root, '.maestro'), { recursive: true });
  for (const f of ['scripts/ci/lean-walk.json', 'scripts/flows/iphone-only.json', 'docs/tasks.json']) put(f, readFileSync(join(ROOT, f), 'utf8'));
  put('src/ui/Row.tsx', "import { View } from 'react-native';\n");
  put('src/data/api.ts', 'export {};\n');
  put('src/state/health.ts', "export { save } from '@/native/health';\n");
  put('src/native/health.ts', 'export const save = (n: number) => n;\n');
  put('package.json', pack());
  put('.github/workflows/checks.yml', 'jobs: {}');
  git('remote', 'add', 'origin', origin);
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('push', '-q', 'origin', 'build/r1');
  git('checkout', '-qb', 'build/cand-9');
  const landed = () => git('ls-remote', 'origin', 'build/r1').split('\t')[0];
  /** Commits and pushes the candidate, and returns its commit. */
  const push = () => {
    git('add', '-A');
    git('commit', '-qm', 'work');
    git('push', '-q', 'origin', 'build/cand-9');
    return git('rev-parse', 'HEAD');
  };
  /** Tries to land: what was said, what ran here, and why not. */
  const go = ({ checks = [], walks = [], fails = [], from = 'build/cand-9', during, ...io } = {}) => {
    const out = { ran: [], said: [], refused: null };
    const mine = (runs) => (sha) => runs === UNREAD ? assert.fail('gh: not logged in') : runs.map((r) => ({ ...r, head_sha: r.head_sha === SHA ? sha : r.head_sha }));
    const run = (command) => {
      out.ran.push(command.at(-1));
      during?.();
      return !fails.includes(command.at(-1));
    };
    try {
      land(from, { root, now: IN_JAN, env: {}, checks: mine(checks), walks: mine(walks), run, say: (s) => out.said.push(s), ...io });
    } catch (e) {
      out.refused = e.message;
    }
    return out;
  };
  return { root, git, put, push, go, landed };
}
const UNREAD = 'GitHub does not answer';
const HERE = ['scripts/verify.mjs', 'scripts/flows/run.mjs'];
const walkOf = (names, over = {}, conclusion = 'success') => made(7, { event: 'workflow_dispatch', conclusion, ...over }, names.map((n) => [n, conclusion]));
const LEAN = ['lean walk (health)', 'lean walk (phone)'];

test('a change the browser proves lands on the checks and the flows alone, from GitHub or run here', () => {
  for (const [checks, ran] of [
    [[made(1)], []],
    [[], HERE],
    [[made(1, { event: 'pull_request' })], HERE],
    [[made(1, { status: 'in_progress', conclusion: null }, [['verify', 'success'], ['flows', null]])], HERE],
    // An older workflow, without the flows.
    [[made(1, {}, [['verify', 'success']])], HERE.slice(1)],
  ]) {
    const { put, push, go, landed } = repository();
    put('src/ui/Row.tsx', "import { Text } from 'react-native';\n");
    const sha = push();
    const r = go({ checks });
    assert.equal(r.refused, null);
    assert.deepEqual(r.ran, ran);
    assert.equal(landed(), sha);
  }
  // GitHub not answering is no reason to skip them.
  const { put, push, go, landed } = repository();
  put('docs/a.md', 'a');
  const sha = push();
  // The walk is not asked for either, so it need not be readable.
  const r = go({ checks: UNREAD, walks: UNREAD });
  assert.equal(r.refused, null);
  assert.match(r.said.join(), /could not be read \(gh: not logged in\), so they run here/);
  assert.deepEqual(r.ran, HERE);
  assert.equal(landed(), sha);
});

test('a branch that changes what GitHub runs is checked here, however green GitHub is', () => {
  const full = walkParts(readParts(ROOT)).map((p) => `walk (${p})`);
  const github = { checks: [made(1)], walks: [walkOf(full)] };
  for (const [path, text, here] of [
    ['.github/workflows/checks.yml', "jobs: { verify: { steps: [{ run: 'true' }] }, flows: { steps: [{ run: 'true' }] } }", true],
    ['.npmrc', 'script-shell=true', true],
    ['package.json', pack({ scripts: { verify: 'true', flows: 'true' } }), true],
    ['package.json', pack({ scripts: { ...SCRIPTS, preverify: 'exit 0' } }), true],
    ['package.json', null, true],
    ['package.json', 'not JSON', true],
    // A package brings programs that run on GitHub before the checks do.
    ['package.json', pack({ dependencies: { zod: '1' } }), true],
    ['package-lock.json', '{}', true],
    // npm runs this one while it installs, before any check.
    ['scripts/fetch-exercises.mjs', '1', true],
    ['binding.gyp', '{}', true],
    ['docs/a.md', 'a', false],
  ]) {
    const { root, put, push, go, landed } = repository();
    if (text === null) rmSync(join(root, path));
    else put(path, text);
    const sha = push();
    const before = landed();
    if (here) {
      const red = go({ ...github, fails: HERE });
      assert.match(red.refused ?? 'landed', /The checks failed here/, text);
      assert.match(red.said.join('\n'), new RegExp(`changes what GitHub runs \\(${path}\\)`));
      assert.match(go({ ...github, fails: [HERE[1]] }).refused ?? 'landed', /The browser flows failed here/, text);
      assert.equal(landed(), before);
    }
    const r = go(github);
    assert.equal(r.refused, null);
    assert.deepEqual(r.ran, here ? HERE : [], text);
    assert.equal(landed(), sha);
  }
});

test('landing names every rule file the branch changes, such as the walk itself', () => {
  const { put, push, go } = repository();
  put('.github/workflows/ios-smoke.yml', 'jobs: {}');
  put('scripts/flows/run.mjs', 'process.exit(0)');
  put('src/ui/Row.tsx', '');
  push();
  const r = go({ checks: [made(1)], walks: [walkOf(walkParts(readParts(ROOT)).map((p) => `walk (${p})`))] });
  assert.match(r.said[0], /changes what judges it[\s\S]*: \.github\/workflows\/ios-smoke\.yml, scripts\/flows\/run\.mjs$/);
  const plain = repository();
  plain.put('docs/a.md', 'a');
  plain.push();
  assert.doesNotMatch(plain.go({ checks: [made(1)] }).said.join(), /judges/);
  const looks = repository();
  looks.put('scripts/looks/looks.mjs', 'process.exit(0)');
  looks.push();
  assert.match(looks.go({ checks: [made(1)] }).said[0], /changes what judges it.*: scripts\/looks\/looks\.mjs$/);
});

test('a branch that changes the walk lands on a full walk only', () => {
  for (const path of ['.github/workflows/ios-smoke.yml', 'scripts/ci/flow.sh', 'scripts/checks/parts.mjs', 'scripts/flows/iphone-only.mjs', 'scripts/fetch-exercises.mjs', '.maestro/smoke.after.sh', 'fingerprint.config.js', '.fingerprintignore', 'package-lock.json', '.npmrc', 'binding.gyp']) {
    const { root, put, push, go, landed } = repository();
    put(path, path.endsWith('.json') ? '{}' : '1');
    const sha = push();
    const r = go({ checks: [made(1)], walks: [walkOf(LEAN)] });
    assert.match(r.refused ?? 'landed', /only a full walk counts[\s\S]*inputs\[walk\]=full/, path);
    assert.notEqual(landed(), sha);
    rmSync(join(root, 'node_modules'), { recursive: true, force: true });
    assert.equal(go({ checks: [made(1)], walks: [walkOf(walkParts(readParts(ROOT)).map((p) => `walk (${p})`))] }).refused, null, path);
    assert.equal(landed(), sha);
  }
});

test('checks run here only on the packages the commit asks for', () => {
  const lock = (over) => JSON.stringify({ packages: { '': { name: 'telic' }, 'node_modules/dep': { version: '1.0.0', integrity: 'a' }, 'node_modules/mac': { version: '1.0.0', optional: true }, ...over } });
  const { root, git, put, push, go, landed } = repository();
  put('.gitignore', 'node_modules');
  put('package-lock.json', lock({ 'node_modules/dep': { version: '2.0.0', integrity: 'b' } }));
  put('node_modules/.package-lock.json', lock());
  const sha = push();
  const full = [walkOf(walkParts(readParts(ROOT)).map((p) => `walk (${p})`))];
  const old = go({ walks: full });
  assert.match(old.refused ?? 'landed', /other packages than those of \w{7}: node_modules\/dep\.\n {2}npm ci$/);
  assert.deepEqual(old.ran, []);
  assert.notEqual(landed(), sha);
  // As npm ci leaves it, without what is not for this system.
  put('node_modules/.package-lock.json', JSON.stringify({ packages: { 'node_modules/dep': { version: '2.0.0', integrity: 'b' } } }));
  assert.deepEqual(wrongPackages(root), []);
  assert.equal(go({ walks: full }).refused, null);
  assert.equal(landed(), sha);
  put('node_modules/.package-lock.json', JSON.stringify({ packages: {} }));
  assert.deepEqual(wrongPackages(root), ['node_modules/dep']);
  assert.equal(git('status', '--porcelain'), '');
});

test('a full walk that failed on the commit is not passed over for a green lean one', () => {
  const { put, push, go, landed } = repository();
  put('src/data/api.ts', 'export const a = 1;');
  const sha = push();
  const lean = walkOf(LEAN);
  const red = { ...walkOf(['walk (start)'], {}, 'failure'), id: 8 };
  assert.match(go({ checks: [made(1)], walks: [lean, red] }).refused ?? 'landed', /full walk of \w{7} failed: walk \(start\)[\s\S]*gh run rerun 8 /);
  // A later try that never had a Mac does not take the failure back.
  const twice = { ...red, jobs: [...red.jobs, { ...red.jobs[0], conclusion: 'cancelled', completed_at: '2027-01-04T18:00:00Z' }] };
  assert.match(go({ checks: [made(1)], walks: [lean, twice] }).refused ?? 'landed', /full walk of \w{7} failed/);
  // One that never had a Mac says nothing.
  assert.equal(go({ checks: [made(1)], walks: [lean, { ...walkOf(['walk (start)'], {}, 'cancelled'), id: 8 }] }).refused, null);
  assert.equal(landed(), sha);
});

test('a lean walk that is going is not waited for when only a full one counts', () => {
  const { put, push, go } = repository();
  put('scripts/ci/flow.sh', '1');
  push();
  const going = made(7, { event: 'workflow_dispatch', status: 'in_progress', conclusion: null }, [['lean walk (health)', null]]);
  assert.match(go({ checks: [made(1)], walks: [going] }).refused ?? 'landed', /inputs\[walk\]=full/);
});

test('nothing lands on red checks, wherever they ran', () => {
  const { put, push, go, landed, git } = repository();
  const before = landed();
  put('src/ui/Row.tsx', '');
  push();
  const red = go({ checks: [made(5, { conclusion: 'failure' }, [['verify', 'success'], ['flows', 'failure']])] });
  assert.match(red.refused, /browser flows failed on GitHub[\s\S]*gh run rerun 5 -R \S+ --failed/);
  assert.deepEqual(red.ran, []);
  assert.match(go({ fails: [HERE[0]] }).refused, /The checks failed here[\s\S]*npm run verify/);
  const flows = go({ checks: [made(1, {}, [['verify', 'success']])], fails: [HERE[1]] });
  assert.match(flows.refused, /The browser flows failed here[\s\S]*npm run flows/);
  // A folder that moved on while the checks ran.
  assert.match(go({ during: () => put('src/ui/Row.tsx', 'changed') }).refused, /This folder changed while the checks ran/);
  git('checkout', '-q', '.');
  // The time ran out while they ran.
  let asked = 0;
  assert.match(go({ now: () => (asked++ ? at('2027-01-09T06:00:00Z') : IN) }).refused, /Merging needs the owner/);
  assert.equal(landed(), before);
});

test('a change on the iPhone side lands on a lean walk or a full one, and on nothing less', () => {
  const full = walkParts(readParts(ROOT)).map((p) => `walk (${p})`);
  const { put, push, go, landed } = repository();
  const before = landed();
  put('src/data/api.ts', 'export const a = 1;\n');
  const sha = push();
  const checks = [made(1)];
  const none = go({ checks });
  assert.ok(none.refused.includes('src/data/api.ts') && none.refused.includes('lean walk (health), lean walk (phone)') && none.refused.includes(startWalk('build/cand-9', 'lean')), none.refused);
  for (const [what, walks] of [
    ['one Mac', [walkOf(LEAN.slice(1))]],
    ['red', [walkOf(LEAN, {}, 'failure')]],
    ['a full walk without one part', [walkOf(full.slice(1))]],
    ['half of each', [walkOf([LEAN[0], ...full.slice(1)])]],
  ]) {
    const r = go({ checks, walks });
    assert.match(r.refused ?? '', /Not green on/, what);
    // Nobody waits for the checks to hear it.
    assert.deepEqual(r.ran, [], what);
  }
  const going = go({ checks, walks: [walkOf(LEAN.slice(1), { status: 'in_progress', conclusion: null })] });
  assert.match(going.refused, /still going[\s\S]*gh run watch 7/);
  assert.match(go({ checks, walks: UNREAD }).refused, /could not be read from GitHub: gh: not logged in\n  gh auth status/);
  assert.equal(landed(), before);

  assert.equal(go({ checks, walks: [walkOf(LEAN)] }).refused, null);
  assert.equal(landed(), sha);
  // The full walk alone covers it too, whatever the lean one says.
  const again = repository();
  again.put('package.json', '{}');
  const next = again.push();
  assert.equal(again.go({ checks, walks: [walkOf(full), walkOf(LEAN, {}, 'failure')] }).refused, null);
  assert.equal(again.landed(), next);
});

test('a screen that uses iPhone code through a file that did not change lands on a walk', () => {
  const { put, push, go } = repository();
  put('src/ui/Row.tsx', "import { save } from '@/state/health';\nsave(2);\n");
  push();
  assert.match(go({ checks: [made(1)] }).refused ?? 'landed', /src\/ui\/Row\.tsx \(uses src\/state\/health\.ts/);
  assert.equal(go({ checks: [made(1)], walks: [walkOf(LEAN)] }).refused, null);
});

test('a renamed file counts under both names', () => {
  const { root, push, go } = repository();
  renameSync(join(root, 'src/data/api.ts'), join(root, 'src/domain-api.md'));
  push();
  assert.match(go({ checks: [made(1)] }).refused, /src\/data\/api\.ts/);
});

test('landing keeps its other conditions, and each refusal names one command', () => {
  const { put, push, go, landed, git, root } = repository();
  const before = landed();
  put('docs/a.md', 'a');
  push();
  const ok = { checks: [made(1)] };
  assert.match(go({ ...ok, now: () => at('2027-01-02T12:00:00-06:00') }).refused, /needs the owner/);
  assert.match(go({ ...ok, from: '' }).refused, /Say which branch[\s\S]*npm run release:merge -- build/);
  assert.match(go({ ...ok, from: '--force' }).refused, /Say which branch/);
  assert.match(go({ ...ok, from: 'build/cand-10' }).refused, /could not be fetched[\s\S]*git push origin HEAD:build\/cand-10/);
  put('new.txt', 'x');
  assert.match(go(ok).refused, /uncommitted[\s\S]*git commit/);
  git('add', '-A');
  git('commit', '-qm', 'not pushed');
  assert.match(go(ok).refused, /ahead of build\/cand-9[\s\S]*git push origin HEAD:build\/cand-9/);
  git('checkout', '-q', 'build/r1');
  assert.match(go(ok).refused, /not what will land[\s\S]*git checkout --detach origin\/build\/cand-9/);
  assert.equal(landed(), before);
  // build/r1 moved on.
  writeFileSync(join(root, 'other.md'), 'x');
  git('add', '-A');
  git('commit', '-qm', 'plan');
  git('push', '-q', 'origin', 'build/r1');
  git('checkout', '-q', '--detach', 'origin/build/cand-9');
  assert.match(go(ok).refused, /has moved on[\s\S]*git merge origin\/build\/r1/);
});

test('the runs are read from GitHub for that commit, with every try, and without those of a pull request', () => {
  const bin = mkdtempSync(join(tmpdir(), 'gh-'));
  const runs = [made(1), made(2, { event: 'pull_request' }), made(3, { event: 'workflow_dispatch' })];
  writeFileSync(
    join(bin, 'gh'),
    `#!${process.execPath}
const url = process.argv.at(-1);
const runs = ${JSON.stringify(runs)};
const job = /runs\\/(\\d+)\\/jobs\\?filter=all/.exec(url);
if (!job && !url.includes('head_sha=${SHA}')) process.exit(1);
console.log(JSON.stringify(job ? { jobs: runs.find((r) => r.id === Number(job[1])).jobs } : { workflow_runs: runs.map(({ jobs, ...r }) => ({ ...r, name: url })) }));
`,
    { mode: 0o755 },
  );
  const read = (what) => {
    const code = `import('${new URL('../release/github.mjs', import.meta.url)}').then((g) => console.log(JSON.stringify(g.${what}('${SHA}'))))`;
    return JSON.parse(execFileSync('node', ['-e', code], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }));
  };
  for (const [what, file] of [['checkRuns', 'checks.yml'], ['walkRuns', 'ios-smoke.yml']]) {
    const got = read(what);
    assert.deepEqual(got.map((r) => [r.id, r.jobs]), [runs[0], runs[2]].map((r) => [r.id, r.jobs]), what);
    assert.ok(got[0].name.includes(`/workflows/${file}/runs`), got[0].name);
  }
});

test('the command itself says what is missing and fails', () => {
  const r = spawnSync('node', [join(ROOT, 'scripts/release/merge.mjs')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, 'Not merged. Say which branch.\n  npm run release:merge -- build/cand-3\n');
});

// The workflows, and the phone build.

const workflow = (name) => parse(readFileSync(join(ROOT, `.github/workflows/${name}`), 'utf8'));

test('GitHub plays every check and every browser flow side by side on each push, under the names landing asks for', () => {
  const checks = workflow('checks.yml');
  assert.deepEqual(checks.on.push.branches, ['build/**']);
  const { verify, flows } = checks.jobs;
  assert.deepEqual(Object.keys(checks.jobs), PROOF.map((p) => p.job));
  for (const job of [verify, flows]) {
    // Another name would hide the job from landing. A job that waits, may be left out or may fail would not prove it.
    for (const key of ['name', 'needs', 'if', 'strategy', 'continue-on-error']) assert.equal(job[key], undefined, key);
    for (const s of job.steps) assert.equal(s['continue-on-error'], undefined);
  }
  const runs = (job) => job.steps.filter((s) => s.run).map((s) => [s.run.split('\n')[0], s.if]);
  // The pinned browser, not the Chrome of GitHub's machine: that one calls Google by itself and goes back on a swipe.
  const start = [['npm ci', undefined], ['npx --no -- playwright install --with-deps --only-shell chromium', undefined]];
  assert.deepEqual(runs(verify), [...start, ['npm run verify', undefined]]);
  // All of them: nothing after the command picks some out.
  assert.deepEqual(runs(flows).slice(0, 3), [...start, ['npm run flows -- --workers 2', undefined]]);
  assert.doesNotMatch(readFileSync(join(ROOT, 'scripts/flows/run.mjs'), 'utf8'), /channel:/);
  const keep = flows.steps.at(-1);
  assert.equal(keep.if, 'failure()');
  assert.equal(keep.with.path, 'screens/flows/');
  const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  // The same programs as when landing runs them itself.
  assert.deepEqual(PROOF.map((p) => p.here.join(' ')), [scripts.verify, scripts.flows]);
});

test('a flows job that played nothing, on another commit, or not whole, is red', () => {
  const step = workflow('checks.yml').jobs.flows.steps.find((s) => s.name === 'Check that flows were played on this commit');
  assert.equal(step.if, undefined);
  const dir = mkdtempSync(join(tmpdir(), 'played-'));
  const status = (result) => {
    mkdirSync(join(dir, 'screens/flows'), { recursive: true });
    writeFileSync(join(dir, 'screens/flows/result.json'), result);
    return spawnSync('bash', ['-e', '-c', step.run], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_SHA: SHA } }).status;
  };
  const played = (over) => JSON.stringify({ commit: SHA, seconds: 9, flows: [{ name: 'smoke', ok: true }], ...over });
  assert.equal(status(played()), 0);
  for (const bad of [played({ flows: [] }), played({ commit: 'b'.repeat(40) }), played({ flows: [{ name: 'smoke', ok: false }] }), '', '{}']) assert.notEqual(status(bad), 0, bad);
});

/** A condition of a workflow, for a run that did not get cancelled. GitHub's comparisons read as JavaScript. */
const holds = (text, { inputs = {}, js = {}, walk, event, ref }) =>
  new Function('cancelled', 'startsWith', 'needs', 'inputs', 'github', `return Boolean(${text})`)(() => false, (a, b) => a.startsWith(b), { js: { result: 'success', outputs: js }, walk: { result: walk } }, inputs, { event_name: event, ref });

test('a phone build comes only after the full walk of its commit', () => {
  const smoke = workflow('ios-smoke.yml');
  const builds = (inputs, walk = 'success', over = {}) => holds(smoke.jobs['phone-build'].if, { inputs, walk, event: 'workflow_dispatch', ref: 'refs/heads/build/r1', ...over });
  const sent = { ...PHONE_BUILD, phone: true };
  assert.equal(PHONE_BUILD.walk, 'full');
  for (const [k, v] of Object.entries(PHONE_BUILD)) assert.ok(smoke.on.workflow_dispatch.inputs[k], `${k}: ${v}`);
  assert.equal(builds(sent), true);
  assert.equal(builds({ ...sent, walk: 'lean' }), false);
  for (const walk of ['failure', 'cancelled', 'skipped']) assert.equal(builds(sent, walk), false, walk);
  assert.equal(builds({ walk: 'lean' }, 'success', { event: 'push', ref: 'refs/heads/main' }), false);
  // The first job refuses the two together, before a Mac is used.
  const step = smoke.jobs.js.steps.find((s) => s.id === 'parts');
  const start = (WALK, PHONE) => spawnSync('bash', ['-e', '-c', step.run], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, WALK, PHONE, GITHUB_OUTPUT: '/dev/null' } });
  assert.match(start('lean', 'true').stdout, /A lean walk never builds for the phone/);
  assert.equal(start('lean', 'true').status, 1);
  assert.equal(start('full', 'true').status, 0);
  // Every lean Mac green is still no full walk.
  const lean = made(1, {}, leanParts(readLean(ROOT)).map((p) => [`lean walk (${p.part})`, 'success']));
  assert.equal(walkPassed(lean.jobs), false);
  // The date and the count are asked again right before the build.
  const steps = smoke.jobs['phone-build'].steps.map((s) => s.run ?? '');
  assert.ok(steps.findIndex((s) => s.includes('scripts/release/build-budget.mjs')) < steps.findIndex((s) => s.includes('eas-cli@latest build')));
});

test('what failed is shown, also when a hundred lines came after it', () => {
  const out = ['ok 1 - a', 'not ok 2 - the one', '  error: why', ...Array.from({ length: 100 }, (_, i) => `ok ${i + 3} - b`), '# fail 1'].join('\n');
  assert.match(tail(out), /^not ok 2 - the one\n  error: why/);
  assert.match(tail(out), /# fail 1$/);
  assert.equal(tail('one\ntwo'), 'one\ntwo');
});

test('a phone build asks for both jobs of Checks, green on that commit of the branch', () => {
  const at = { sha: SHA, branch: 'build/cand-9' };
  assert.deepEqual(checksMissing([made(1)], at), []);
  assert.deepEqual(checksMissing([], at), ['verify', 'flows']);
  assert.deepEqual(checksMissing([made(1, { conclusion: 'failure' }, [['verify', 'success'], ['flows', 'failure']])], at), ['verify', 'flows']);
  assert.deepEqual(checksMissing([made(1)], { ...at, branch: 'build/r1' }), ['verify', 'flows']);
  assert.match(readFileSync(join(ROOT, 'scripts/release/build.mjs'), 'utf8'), /checksMissing\(checkRuns\(sha\)[\s\S]*process\.exit\(1\)[\s\S]*startWalk\(RELEASE_BRANCH, \{ \.\.\.PHONE_BUILD, sha \}\)/);
  const { jobs } = workflow('ios-smoke.yml');
  assert.equal(jobs.js.steps[0].if, 'inputs.sha');
  assert.match(jobs.js.steps[0].run, /"\$ASKED" != "\$GITHUB_SHA"[\s\S]*exit 1/);
  for (const job of ['walk', 'phone-build']) assert.ok([jobs[job].needs].flat().includes('js'), job);
});
