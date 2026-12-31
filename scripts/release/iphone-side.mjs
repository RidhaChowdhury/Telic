#!/usr/bin/env node
/**
 * What has to be seen on an iPhone before it lands (docs/GUARDRAILS.md, section 3).
 *   node scripts/release/iphone-side.mjs    says whether this branch needs a walk, and lands nothing
 *
 * Turned round, so that nothing is forgotten: a file is free of a walk only when a browser or a test proves it whole.
 * Everything else, known here or not, needs one.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { readLean } from '../checks/parts.mjs';
import { readIphoneOnly, stepsOf } from '../flows/iphone-only.mjs';
import { RELEASE_BRANCH } from './rule.mjs';

const TEST = /^tests\/|(^|\/)__tests__\/|\.test\.[cm]?[jt]sx?$/;
const DOC = /^docs\/|\.md$/;
/** One file for the iPhone and another for the browser, so neither is proven by the other. */
const FORM = /\.(ios|native|web)(?=\.\w+$)/;
const SCREEN = /^src\/(app|ui|state)\/.*\.tsx?$/;
/** The frame of the app, and expo-router's own files, such as the one for links from outside. */
const FRAME = /^src\/app\/(.*\/)?(_layout\.tsx?$|\+)/;
const SCRIPT = /^scripts\/((__tests__|checks|contracts|flows|lint|looks|pictures|tasks)\/|(verify\.mjs|cloud-setup\.sh|release\/(merge|iphone-side)\.mjs)$)/;
/** The walk reads these to know what it plays. */
const WALK_SCRIPT = /^scripts\/(checks\/parts\.mjs|flows\/iphone-only\.(mjs|json))$/;
/** Code that a browser plays past, or that Xcode puts into the widget. */
const INSIDE = [
  [/['"](@\/|src\/|(\.\.?\/)+(src\/)?)native(\/|['"])/, 'uses src/native'],
  [/\bPlatform\b|\bEXPO_OS\b/, 'does something else on an iPhone than in a browser'],
  [/['"]widget['"]/, 'is part of the widget'],
];

/** Packages that do in a browser what they do on an iPhone. Any other one, such as the camera, needs a walk. */
const IN_BROWSER = /^(react|react-native|zod|zustand|tamagui|@tamagui\/.+|lucide-react-native|expo-router|expo-image|expo-font|expo-constants|@expo-google-fonts\/.+|react-native-(svg|gesture-handler|reanimated|safe-area-context)|@react-native-async-storage\/async-storage)(\/|$)/;
const IMPORT = /(?:\bfrom|\bimport|\brequire\(|\bimport\()\s*['"]([^'"\s]+)['"]/g;

function inside(text) {
  if (text === null) return null;
  const known = INSIDE.find(([re]) => re.test(text));
  if (known) return known[1];
  const other = [...text.matchAll(IMPORT)].map((m) => m[1]).find((name) => !/^(\.|@\/|src\/)/.test(name) && !IN_BROWSER.test(name));
  return other ? `uses ${other}, which a browser does not prove` : null;
}

const stem = (path) => path.replace(/(\.(ios|native|web))?\.\w+$/, '');
const flowName = (path) => path.replace(/^\.maestro\//, '');

/** True when the lists differ only by flows that came or went, and the browser plays each of those. */
function onlyBrowserFlows(before, after, onPhone) {
  if (before === null || after === null) return false;
  const [was, is] = [JSON.parse(before), JSON.parse(after)];
  const flows = (list) => new Set(list.parts.flatMap((p) => p.flows));
  const [a, b] = [flows(was), flows(is)];
  const moved = new Set([...[...a].filter((f) => !b.has(f)), ...[...b].filter((f) => !a.has(f))]);
  const rest = (list) => ({ ...list, parts: list.parts.map((p) => ({ ...p, flows: p.flows.filter((f) => !moved.has(f)) })) });
  return [...moved].every((f) => !onPhone.has(`${f}.yml`)) && isDeepStrictEqual(rest(was), rest(is));
}

function why({ path, before, after }, { forms, onPhone }) {
  if (TEST.test(path) || DOC.test(path)) return null;
  if (FORM.test(path)) return 'has a form of its own for the iPhone or the browser';
  if (path.startsWith('src/domain/')) return null;
  if (SCREEN.test(path)) {
    if (FRAME.test(path)) return 'is the frame around every screen';
    if (forms.has(stem(path))) return 'has a form of its own for the iPhone or the browser';
    // Before as well: taking native code out of a screen changes the iPhone too.
    return inside(after) ?? inside(before);
  }
  if (WALK_SCRIPT.test(path)) return 'decides what the walk plays';
  if (SCRIPT.test(path)) return null;
  if (path === '.maestro/parts.json') return onlyBrowserFlows(before, after, onPhone) ? null : 'changes the Macs of the walk';
  if (/^\.maestro\/.*\.yml$/.test(path) && path !== '.maestro/config.yml') return onPhone.has(flowName(path)) ? 'is played by the lean walk' : null;
  return 'is proven by no browser and no test';
}

/**
 * The changed files that need a walk, each with its reason. Empty when none does.
 * @param {{ path: string, before: string|null, after: string|null }[]} changes a renamed file is two: gone under the old name, new under the new one
 * @param {{ files: Iterable<string>, onPhone: Set<string> }} world files: every path before and after. onPhone: what the lean walk plays, as named under .maestro
 */
export function iphoneSide(changes, { files, onPhone }) {
  const forms = new Set([...files].filter((f) => FORM.test(f)).map(stem));
  return changes.map((c) => ({ path: c.path, why: why(c, { forms, onPhone }) })).filter((c) => c.why);
}

/** Every file under .maestro that the lean walk plays or that is left to an iPhone, step files too. */
export function playedOnPhone(root = '.') {
  const lean = readLean(root);
  const only = readIphoneOnly(root) ?? { flows: [], steps: [] };
  const flows = [...lean.always, ...lean.parts.flatMap((p) => p.flows), ...only.flows].map((f) => f.flow);
  return new Set([...flows.flatMap((f) => [`${f}.yml`, ...stepsOf(root, f)]), ...only.steps.map((s) => s.file)]);
}

/** What `iphoneSide` asks for, read from git. The working copy has to be on `sha`. */
export function changedBetween(base, sha, root = '.') {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
  const names = (text) => text.split('\0').filter(Boolean);
  const tree = (commit) => new Set(names(git('ls-tree', '-r', '-z', '--name-only', '--full-tree', commit)));
  const [was, is] = [tree(base), tree(sha)];
  const read = (commit, files, path) => ((SCREEN.test(path) || path === '.maestro/parts.json') && files.has(path) ? git('show', `${commit}:${path}`) : null);
  return {
    changes: names(git('diff-tree', '-r', '-z', '--name-only', '--no-renames', base, sha)).map((path) => ({ path, before: read(base, was, path), after: read(sha, is, path) })),
    files: new Set([...was, ...is]),
    onPhone: playedOnPhone(root),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = execFileSync('git', ['merge-base', `origin/${RELEASE_BRANCH}`, 'HEAD'], { encoding: 'utf8' }).trim();
  const found = changedBetween(base, 'HEAD');
  const side = iphoneSide(found.changes, found);
  for (const c of side) console.log(`${c.path} ${c.why}`);
  console.log(side.length ? `\n${side.length} of ${found.changes.length} changed files need a walk before landing.` : `None of the ${found.changes.length} changed files needs a walk.`);
}
