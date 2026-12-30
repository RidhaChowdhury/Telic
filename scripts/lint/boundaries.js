/**
 * The boundaries in docs/ARCHITECTURE.md as ESLint rules (ESLint 9 flat config).
 * Uses only plugins that eslint-config-expo already brings in. In the build it is spread into
 * eslint.config.js, and server/ stops being ignored.
 *
 * Each block is named after the rule it enforces (B1 to B9), so a lint error points at the document.
 */
const path = require('node:path');

const TESTS = ['**/__tests__/**', '**/*.test.ts', '**/*.test.tsx'];
const layer = (id, target, from, message, except) => ({ target, from, message: `${id}: ${message}`, ...(except && { except }) });

/** @param {{ root?: string }} [opts] */
module.exports = function boundaries({ root = path.resolve(__dirname, '..', '..', '..') } = {}) {
  const src = (p) => `./src/${p}`;
  return [
    {
      name: 'telic/layers',
      files: ['src/**/*.{ts,tsx}', 'server/src/**/*.ts'],
      ignores: TESTS,
      rules: {
        'import/no-restricted-paths': [
          'error',
          {
            basePath: root,
            zones: [
              ...['domain', 'data', 'native', 'state', 'ui', 'app'].map((d) => layer('B1', src('contracts'), src(d), 'contracts import only zod and each other')),
              ...['data', 'native', 'state', 'ui', 'app'].map((d) => layer('B2', src('domain'), src(d), 'domain is pure: it may import contracts only')),
              ...['state', 'ui', 'app'].map((d) => layer('B3', src('data'), src(d), 'data sits below state, ui and app')),
              ...['data', 'state', 'ui', 'app'].map((d) => layer('B4', src('native'), src(d), 'native wrappers import domain types only')),
              ...['ui', 'app'].map((d) => layer('B5', src('state'), src(d), 'state never imports a component or a screen')),
              layer('B6', src('ui'), src('app'), 'components never import a screen'),
              ...['data', 'native'].map((d) => layer('B6', src('ui'), src(d), 'components get data from hooks in state')),
              ...['data', 'native'].map((d) => layer('B7', src('app'), src(d), 'screens get data from hooks in state')),
              layer('B8', './server/src', './src', 'the Worker shares contracts with the app, nothing else', ['./contracts']),
              layer('B8', './src', './server', 'the app never imports Worker code'),
            ],
          },
        ],
      },
    },
    {
      name: 'telic/domain-is-pure',
      files: ['src/domain/**/*.ts', 'src/contracts/**/*.ts'],
      ignores: TESTS,
      rules: {
        'no-restricted-imports': ['error', { patterns: [{ regex: '^(react|react-native|expo|@expo|drizzle-orm|tamagui|@tamagui)([-/].*)?$', message: 'B2: domain and contracts run without React Native.' }] }],
        'no-restricted-globals': ['error', { name: 'fetch', message: 'B2: no network in domain.' }],
        'no-restricted-syntax': [
          'error',
          { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'B2: pass the time in, so tests can fix it.' },
          { selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']", message: 'B2: pass the time in, so tests can fix it.' },
          { selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']", message: 'B2: pass the id or seed in.' },
        ],
      },
    },
    {
      name: 'telic/one-way-in',
      files: ['src/**/*.{ts,tsx}'],
      ignores: [...TESTS, 'src/domain/**', 'src/contracts/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: 'lucide-react-native', message: 'B9: use a named icon from @/ui/kit.' },
              { name: 'expo-sqlite', message: 'B9: only src/data/db opens the database.' },
              { name: 'expo-secure-store', message: 'B9: only src/data/secrets.ts reads the keychain.' },
              { name: '@react-native-async-storage/async-storage', message: 'B9: only src/data stores anything.' },
              { name: '@kingstinct/react-native-healthkit', message: 'B9: only the Apple Health source and src/native talk to HealthKit.' },
              { name: 'expo-notifications', message: 'B9: only src/native schedules notifications.' },
              { name: 'expo-location', message: 'B9: only src/native reads location.' },
            ],
            patterns: [{ regex: '^(tamagui|@tamagui/.*)$', message: 'B9: use @/ui/kit.' }],
          },
        ],
        'no-restricted-globals': ['error', { name: 'fetch', message: 'B9: only src/data makes requests.' }],
      },
    },
    // The one place each of those is allowed.
    { name: 'telic/one-way-in-kit', files: ['src/ui/kit/**', 'src/ui/tamagui.config.ts'], rules: { 'no-restricted-imports': 'off' } },
    { name: 'telic/one-way-in-data', files: ['src/data/**'], rules: { 'no-restricted-imports': 'off', 'no-restricted-globals': 'off' } },
    { name: 'telic/one-way-in-native', files: ['src/native/**'], rules: { 'no-restricted-imports': 'off' } },
  ];
};
