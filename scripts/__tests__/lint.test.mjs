import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
let RuleTester;
try {
  ({ RuleTester } = require('eslint'));
} catch {
  // Packages are not installed.
}

test('look rules', { skip: !RuleTester && 'run npm ci first' }, () => {
  const { rules } = require('../lint/telic.js');
  const tester = new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } } });
  const raw = (code, n = 1) => ({ code, errors: Array.from({ length: n }, () => ({ messageId: 'raw' })) });
  tester.run('no-raw-colour', rules['no-raw-colour'], {
    valid: ['<Card backgroundColor="tone" />', '<Text>#1 pick</Text>', 'const id = "#a1";', '<View style={{ color: palette.ink }} />', 'const red = 1;'],
    invalid: [raw('<Card backgroundColor="#fff" />'), raw('<Text color="red" />'), raw('const s = { color: dark ? "#111110" : palette.ink };'), raw('const c = "rgba(0,0,0,.5)";'), raw('const c = `hsl(1 2% 3%)`;')],
  });
  tester.run('no-raw-type', rules['no-raw-type'], {
    valid: ['<Text style={type.body} />', 'const s = { ...type.meta };', '<Text fontSize={type.body.fontSize} />'],
    invalid: [raw('<Text fontSize={15} />'), raw('const s = { fontWeight: on ? "700" : "500" };', 2), raw('const s = { lineHeight: 20 };')],
  });
  tester.run('no-raw-space', rules['no-raw-space'], {
    valid: ['<Column gap="m" />', '<Column gap={0} />', '<View style={{ gap: space.hair }} />', '<View style={{ width: 6 }} />', '<Row padding={space.m * 2} />'],
    invalid: [raw('<Column gap={6} />'), raw('<View style={{ marginTop: -4 }} />'), raw('const s = { borderRadius: 3 };'), raw('<Row px={12} />')],
  });
});
