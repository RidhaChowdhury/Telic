// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'js-half/*', 'docs/*', '.claude/*', 'coverage/*'],
  },
  // How Telic looks and what may import what: scripts/lint, docs/DESIGN_SYSTEM.md, docs/ARCHITECTURE.md.
  ...require('./scripts/lint'),
]);
