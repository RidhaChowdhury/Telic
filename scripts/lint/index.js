/**
 * The project's own lint rules, spread into eslint.config.js by task S0-03.
 *
 * Files that break the boundaries of ARCHITECTURE.md today are listed in docs/build/boundary-todo.json and are
 * let through until S2-04 has fixed them. That list may only get shorter: scripts/checks/diff.mjs holds it.
 */
const fs = require('node:fs');
const path = require('node:path');
const telic = require('./telic');

const root = path.resolve(__dirname, '..', '..');
const TESTS = ['**/__tests__/**', '**/*.test.ts', '**/*.test.tsx'];
const todoFile = path.join(root, 'docs/build/boundary-todo.json');
const todo = fs.existsSync(todoFile) ? JSON.parse(fs.readFileSync(todoFile, 'utf8')) : [];
/** Comes from docs/contracts/lint and moves here with the contracts (S0-06). */
const boundaries = fs.existsSync(path.join(__dirname, 'boundaries.js')) ? require('./boundaries')({ root }) : [];

module.exports = [
  {
    name: 'telic/look',
    files: ['src/app/**/*.tsx', 'src/ui/**/*.{ts,tsx}', 'src/native/**/*.tsx'],
    ignores: [...TESTS, 'src/ui/tokens.ts', 'src/ui/tamagui.config.ts'],
    plugins: { telic },
    rules: { 'telic/no-raw-colour': 'error', 'telic/no-raw-type': 'error', 'telic/no-raw-space': 'error' },
  },
  // In the contracts a shape and its type share one name on purpose. TypeScript itself catches real doubles.
  { name: 'telic/contracts', files: ['src/contracts/**/*.ts'], rules: { '@typescript-eslint/no-redeclare': 'off' } },
  ...boundaries,
  ...(todo.length
    ? [{ name: 'telic/boundaries-todo', files: todo.map((f) => f.replace(/[[\]()]/g, '\\$&')), rules: { 'import/no-restricted-paths': 'off', 'no-restricted-imports': 'off', 'no-restricted-globals': 'off', 'no-restricted-syntax': 'off' } }]
    : []),
];
