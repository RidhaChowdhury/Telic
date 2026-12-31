import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { build, type Plugin } from 'esbuild';

/**
 * On the iPhone Tamagui looks a bare word up among our tokens before it takes it as a style. A spacing called `row` turned
 * `flexDirection: 'row'` into 12, so every row in the app was drawn as a column. The browser's code does not do that, so no
 * flow and no look could see it. This runs the iPhone's code, with React Native itself replaced by stand-ins.
 */
const ROOT = join(__dirname, '../../..');

const WORDS: Record<string, readonly string[]> = {
  flexDirection: ['row', 'column', 'row-reverse', 'column-reverse'],
  flexWrap: ['wrap', 'nowrap', 'wrap-reverse'],
  alignItems: ['flex-start', 'flex-end', 'center', 'stretch', 'baseline'],
  alignSelf: ['auto', 'flex-start', 'flex-end', 'center', 'stretch', 'baseline'],
  alignContent: ['flex-start', 'flex-end', 'center', 'stretch', 'space-between', 'space-around'],
  justifyContent: ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly'],
  position: ['absolute', 'relative', 'static'],
  display: ['flex', 'none'],
  overflow: ['hidden', 'visible', 'scroll'],
  borderStyle: ['solid', 'dashed', 'dotted'],
  pointerEvents: ['auto', 'none', 'box-none', 'box-only'],
  width: ['auto'],
  height: ['auto'],
  margin: ['auto'],
};

const STAND_INS = `
const React = require('react');
const part = () => React.forwardRef((p) => {
  if (p.testID) globalThis.__styles[p.testID] = Object.assign({ pointerEvents: p.pointerEvents }, ...[p.style].flat(9).filter(Boolean));
  return React.createElement('i', null, p.children);
});
const off = () => ({ remove() {} });
module.exports = {
  View: part(), Text: part(), Image: part(), ScrollView: part(), TextInput: part(), Pressable: part(),
  StyleSheet: { create: (x) => x, flatten: (s) => Object.assign({}, ...[s].flat(9).filter(Boolean)), hairlineWidth: 1 },
  Platform: { OS: 'ios', select: (o) => o.ios ?? o.native ?? o.default },
  Dimensions: { get: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }), addEventListener: off },
  Appearance: { getColorScheme: () => 'light', addChangeListener: off },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: off },
  PixelRatio: { get: () => 3, getFontScale: () => 1, roundToNearestPixel: (x) => x },
  Keyboard: { addListener: off }, BackHandler: { addEventListener: off }, I18nManager: { isRTL: false },
  PanResponder: { create: () => ({ panHandlers: {} }) }, NativeModules: {}, UIManager: {},
  useColorScheme: () => 'light', useWindowDimensions: () => ({ width: 402, height: 874 }), usePressability: () => ({}),
};`;

const SCREEN = `
import { renderToString } from 'react-dom/server';
import { TamaguiProvider, XStack, YStack } from 'tamagui';
import { config } from '@/ui/tamagui.config';
export function draw(words) {
  globalThis.__styles = {};
  renderToString(
    <TamaguiProvider config={config} defaultTheme="light">
      <XStack testID="Row" />
      <YStack testID="Column" />
      {Object.entries(words).flatMap(([name, all]) =>
        all.map((word) => <YStack key={name + word} testID={name + ': ' + word} {...{ [name]: word }} />))}
    </TamaguiProvider>,
  );
  return globalThis.__styles;
}`;

const likeTheIphone: Plugin = {
  name: 'like-the-iphone',
  setup(b) {
    b.onResolve({ filter: /^@\// }, ({ path }) => ({
      path: ['.ts', '.tsx', '/index.ts', '/index.tsx']
        .map((end) => join(ROOT, 'src', path.slice(2) + end))
        .find((p) => existsSync(p)),
    }));
    b.onResolve({ filter: /^react-native$/ }, () => ({ path: 'react-native', namespace: 'stand-in' }));
    b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({ contents: STAND_INS, resolveDir: ROOT }));
    b.onResolve({ filter: /^(react-native[-/]|@react-native\/|expo)/ }, ({ path }) => ({ path, namespace: 'nothing' }));
    b.onLoad({ filter: /.*/, namespace: 'nothing' }, () => ({ contents: 'module.exports = {}' }));
  },
};

type Drawn = Record<string, Record<string, unknown> | undefined>;

async function onTheIphone(words: typeof WORDS): Promise<Drawn> {
  const made = await build({
    stdin: { contents: SCREEN, resolveDir: ROOT, loader: 'tsx' },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    logLevel: 'silent',
    mainFields: ['react-native', 'main'],
    conditions: ['react-native', 'require'],
    resolveExtensions: ['.ios.tsx', '.ios.ts', '.native.tsx', '.native.ts', '.native.js', '.tsx', '.ts', '.js', '.cjs', '.json'],
    define: {
      'process.env.TAMAGUI_TARGET': '"native"',
      'process.env.NODE_ENV': '"production"',
      'process.env.EXPO_OS': '"ios"',
      __DEV__: 'false',
    },
    plugins: [likeTheIphone],
  });
  const mod = { exports: {} as { draw: (w: typeof WORDS) => Drawn } };
  new Function('module', 'exports', 'require', made.outputFiles[0]?.text ?? '')(mod, mod.exports, jest.requireActual);
  return mod.exports.draw(words);
}

describe('styles as the iPhone gets them', () => {
  let drawn: Drawn;
  beforeAll(async () => {
    drawn = await onTheIphone(WORDS);
  }, 60_000);

  it('draws a row as a row and a column as a column', () => {
    expect(drawn.Row?.flexDirection).toBe('row');
    expect(drawn.Column?.flexDirection).toBe('column');
  });

  it.each(Object.entries(WORDS).flatMap(([name, all]) => all.map((word) => [name, word] as const)))(
    'no token takes the place of %s: %s',
    (name, word) => {
      const got = drawn[`${name}: ${word}`];
      expect(got).toBeDefined();
      // Tamagui may spell one margin out as its four sides.
      const said = name === 'margin' ? (got?.margin ?? got?.marginTop) : got?.[name];
      expect(said).toBe(word);
    },
  );
});
