#!/usr/bin/env node
/**
 * What has to be seen on an iPhone before it lands (docs/GUARDRAILS.md, section 3).
 *   node scripts/release/iphone-side.mjs    says whether this branch needs a walk, and lands nothing
 *
 * Turned round, so that nothing is forgotten: a file is free of a walk only when a browser or a test proves it whole.
 * Everything else, known here or not, needs one.
 */
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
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
  [/\bPlatform\b|\bEXPO_OS\b/, 'does something else on an iPhone than in a browser'],
  [/['"`]widget['"`]/, 'is part of the widget'],
];

/** Packages that do in a browser what they do on an iPhone. Any other one, such as the camera, needs a walk. */
const IN_BROWSER = /^(react|zod|zustand|tamagui|@tamagui\/.+|lucide-react-native|expo-router(?!\/(unstable-)?native-tabs)|expo-image|expo-font|expo-constants|@expo-google-fonts\/.+|react-native-(svg|gesture-handler|reanimated|safe-area-context)|@react-native-async-storage\/async-storage)(\/|$)/;
/**
 * The same for react-native, name by name. What is not here needs a walk: some of it does nothing in a browser (Alert,
 * Keyboard, RefreshControl, Share), some is Apple's own there (Switch, the keyboard of TextInput), some is not there at all.
 */
export const REACT_NATIVE = new Set([
  'ActivityIndicator', 'Animated', 'Dimensions', 'Easing', 'FlatList', 'Image', 'ImageBackground', 'PanResponder', 'PixelRatio', 'Pressable', 'ScrollView', 'SectionList', 'StyleSheet', 'Text',
  'TouchableHighlight', 'TouchableOpacity', 'TouchableWithoutFeedback', 'View', 'VirtualizedList', 'useColorScheme', 'useWindowDimensions',
]);

/**
 * Everything a file takes from other files, as the compiler reads it: { from, names }. `names` is null when it
 * takes the whole module, and `from` when it is worked out while the app runs. Types are left out: they are gone in the app.
 */
function imports(path, text) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const named = (list) => list.elements.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
  // A list of nothing but types is dropped, as the compiler does.
  const add = (from, names) => void ((names === null || names.length) && found.push({ from, names }));
  const look = (node) => {
    if (ts.isImportDeclaration(node)) {
      const c = node.importClause;
      if (!c) add(node.moduleSpecifier.text, null);
      else if (c.phaseModifier !== ts.SyntaxKind.TypeKeyword) add(node.moduleSpecifier.text, c.name || (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) ? null : named(c.namedBindings));
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (!node.isTypeOnly) add(node.moduleSpecifier.text, node.exportClause && ts.isNamedExports(node.exportClause) ? named(node.exportClause) : null);
    } else if (ts.isCallExpression(node) && /^require\.context$/.test(node.expression.getText?.(file) ?? '')) add(null, null);
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) add(node.moduleReference.expression.text ?? null, null);
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
      const [name] = node.arguments;
      add(name && ts.isStringLiteralLike(name) ? name.text : null, null);
    }
    ts.forEachChild(node, look);
  };
  look(file);
  return found;
}

/** A name from the repository root for our own files, or null for a package. */
const ours = (path, from) => (/^@\/|^src\//.test(from) ? posix.normalize(from.replace(/^@\//, 'src/')) : from.startsWith('.') ? posix.join(posix.dirname(path), from) : null);

const NATIVE = /^(src\/)?native(\/|$)/;
const unproven = (name) => `uses ${name}, which a browser does not prove`;

/** Why one import cannot be proven by a browser, or null. */
function unseen(path, { from, names }) {
  if (from === null) return 'loads something that cannot be told from the code';
  const own = ours(path, from);
  if (own) return NATIVE.test(own) ? 'uses src/native' : null;
  if (from !== 'react-native') return IN_BROWSER.test(from) ? null : unproven(from);
  if (names === null) return unproven('react-native as a whole');
  const other = names.find((n) => !REACT_NATIVE.has(n));
  return other ? unproven(other) : null;
}

/**
 * One step on: the file this screen calls takes from src/native or from such a package, or is another file on an iPhone.
 * Further than that is not followed, because the whole app hangs together by a few files (docs/GUARDRAILS.md, section 3).
 */
function behind(path, imported, { forms, files, read }) {
  for (const { from } of imported) {
    const own = from && ours(path, from);
    if (!own) continue;
    if (forms.has(own) || forms.has(`${own}/index`)) return `uses ${own}, which has a form of its own for the iPhone or the browser`;
    const file = [own, `${own}.ts`, `${own}.tsx`, `${own}/index.ts`, `${own}/index.tsx`].find((f) => files.has(f) && /\.tsx?$/.test(f));
    const text = file && read(file);
    if (text && imports(file, text).some((i) => i.from !== 'react-native' && unseen(file, i))) return `uses ${file}, which holds code that a browser does not prove`;
  }
  return null;
}

function inside(path, text, world) {
  if (text === null) return null;
  const known = INSIDE.find(([re]) => re.test(text));
  if (known) return known[1];
  const imported = imports(path, text);
  return imported.map((i) => unseen(path, i)).find(Boolean) ?? behind(path, imported, world);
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

function why({ path, before, after }, { forms, onPhone, files, read }) {
  if (TEST.test(path) || DOC.test(path)) return null;
  if (FORM.test(path)) return 'has a form of its own for the iPhone or the browser';
  if (path.startsWith('src/domain/')) return null;
  if (SCREEN.test(path)) {
    if (FRAME.test(path)) return 'is the frame around every screen';
    if (forms.has(stem(path))) return 'has a form of its own for the iPhone or the browser';
    // Before as well: taking native code out of a screen changes the iPhone too.
    return inside(path, after, { forms, files, read: (p) => read(p, 'after') }) ?? inside(path, before, { forms, files, read: (p) => read(p, 'before') });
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
 * @param {object} world
 * @param {Iterable<string>} world.files every path before and after
 * @param {Set<string>} world.onPhone what the lean walk plays, as named under .maestro
 * @param {(path: string, when: 'before'|'after') => string|null} world.read any file, also one that did not change
 */
export function iphoneSide(changes, { files, onPhone, read }) {
  const all = new Set(files);
  const forms = new Set([...all].filter((f) => FORM.test(f)).map(stem));
  return changes.map((c) => ({ path: c.path, why: why(c, { forms, onPhone, files: all, read }) })).filter((c) => c.why);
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
  const known = new Map();
  const show = (commit, files, path) => {
    const name = `${commit}:${path}`;
    if (!known.has(name)) known.set(name, files.has(path) ? git('show', name) : null);
    return known.get(name);
  };
  const read = (...a) => (SCREEN.test(a[2]) || a[2] === '.maestro/parts.json' ? show(...a) : null);
  return {
    changes: names(git('diff-tree', '-r', '-z', '--name-only', '--no-renames', base, sha)).map((path) => ({ path, before: read(base, was, path), after: read(sha, is, path) })),
    files: new Set([...was, ...is]),
    onPhone: playedOnPhone(root),
    read: (path, when) => (when === 'before' ? show(base, was, path) : show(sha, is, path)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = execFileSync('git', ['merge-base', `origin/${RELEASE_BRANCH}`, 'HEAD'], { encoding: 'utf8' }).trim();
  const found = changedBetween(base, 'HEAD');
  const side = iphoneSide(found.changes, found);
  for (const c of side) console.log(`${c.path} ${c.why}`);
  console.log(side.length ? `\n${side.length} of ${found.changes.length} changed files need a walk before landing.` : `None of the ${found.changes.length} changed files needs a walk.`);
}
