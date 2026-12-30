import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import ts from 'typescript';

/**
 * Every text a person can read in the app and on the store page, with the place it stands.
 *
 * Read from the code: JSX text, templates, and strings with a capital or a space. Left out, because nobody reads them on a
 * screen: tests, generated files, imports, types, test ids, one-word codes such as 'failed', and what goes to the console.
 * The text of an Error is read, because several screens show it as it is. The lists of forbidden words are left out too: a
 * list of plain strings in src/domain/safety, and any constant whose name starts with BANNED.
 */
export interface Shown {
  readonly at: string;
  readonly text: string;
}

const ROOT = join(__dirname, '../../..');
const HIDDEN = /__tests__|\.test\.|[\\/]generated[\\/]|\.d\.ts$/;
/** By the start of the file name, so that preview.md and search-terms.txt are still read. */
const LEGAL = /^(privacy|policy|policies|terms|review(er)?-notes)([._-]|$)/i;

const filesIn = (dir: string, kind: RegExp): string[] =>
  existsSync(join(ROOT, dir))
    ? readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
        .map((f) => join(ROOT, dir, f))
        .filter((f) => kind.test(f) && !HIDDEN.test(f))
    : [];

function isForDevelopers(node: ts.Node, inSafety: boolean): boolean {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return true;
  if (ts.isCallExpression(node)) return node.expression.getText().startsWith('console.');
  if (ts.isJsxAttribute(node)) return node.name.getText() === 'testID';
  if (ts.isVariableDeclaration(node)) return node.name.getText().startsWith('BANNED');
  return inSafety && ts.isArrayLiteralExpression(node) && node.elements.every((e) => ts.isStringLiteralLike(e));
}

function textsOf(file: string): Shown[] {
  const name = relative(ROOT, file).replaceAll('\\', '/');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const inSafety = name.startsWith('src/domain/safety');
  const found: Shown[] = [];
  const add = (node: ts.Node, raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    if (text) found.push({ at: `${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, text });
  };
  const visit = (node: ts.Node): void => {
    if (isForDevelopers(node, inSafety)) return;
    if (ts.isJsxText(node)) add(node, node.text);
    else if (ts.isStringLiteralLike(node) && /\s|^[A-Z]/.test(node.text)) add(node, node.text);
    else if (ts.isTemplateExpression(node))
      add(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' … '));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The app: its screens, its rules, and the permission texts iOS shows. */
export const appTexts = (): Shown[] => [...filesIn('src', /\.tsx?$/), join(ROOT, 'app.config.ts')].flatMap(textsOf);

/** The store page: its decided name, and the drafts in docs/store once they are there. Not the legal texts. */
export const storeTexts = (): Shown[] => [
  { at: 'the name on the App Store', text: 'Telic: AI Health Coach' },
  ...filesIn('docs/store', /\.(md|txt|json)$/)
    .filter((f) => !LEGAL.test(basename(f)))
    .flatMap((f) =>
      readFileSync(f, 'utf8')
        .split(/\n\s*\n/)
        .map((text) => ({ at: relative(ROOT, f), text: text.trim() })),
    ),
];
