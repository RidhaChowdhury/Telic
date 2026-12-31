import { join } from 'node:path';

import { TEXT } from '../kit/text';
import { type } from '../tokens';

// Tamagui's own native text-metrics step, the one that turned lineHeight 38 into 1,216 pt.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { resolveTextMetrics } = require(
  join(__dirname, '../../../node_modules/@tamagui/web/dist/cjs/helpers/nativeTextMetrics.native.js'),
);

const expected: Record<keyof typeof TEXT, number> = {
  hero: type.hero.lineHeight,
  score: type.score.lineHeight,
  readout: type.readout.lineHeight,
  rowTitle: type.rowTitle.lineHeight,
  call: type.call.lineHeight,
  tileValue: type.tileValue.lineHeight,
  meta: type.meta.lineHeight,
  caption: type.caption.lineHeight,
  largeTitle: type.largeTitle.lineHeight,
  title: type.title.lineHeight,
  liftName: type.liftName.lineHeight,
  tabLabel: type.liftTab.lineHeight,
  tabName: type.tabLabel.lineHeight,
  label: type.h2.lineHeight,
  body: type.body.lineHeight,
  strong: type.bodyStrong.lineHeight,
  small: type.small.lineHeight,
  value: type.value.lineHeight,
};

describe('text line heights on iOS', () => {
  it.each(Object.keys(TEXT) as (keyof typeof TEXT)[])('%s keeps its line height in points', (variant) => {
    const style: { fontSize: number; lineHeight?: number } = { fontSize: TEXT[variant].fontSize };
    resolveTextMetrics(style, TEXT[variant].lineHeight, undefined);
    expect(style.lineHeight).toBe(expected[variant]);
  });

  it('a bare number would be read as a multiple of the font size', () => {
    const style: { fontSize: number; lineHeight?: number } = { fontSize: 32 };
    resolveTextMetrics(style, 38, undefined);
    expect(style.lineHeight).toBe(1216);
  });
});
