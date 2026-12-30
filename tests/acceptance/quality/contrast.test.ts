import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { dark, light } from '@/ui/tokens';

/**
 * Text on every surface it is used on. The names are those of docs/tokens.json, which wins over every other document.
 * What may go where is in docs/DESIGN_SYSTEM.md, section 2: muted text is not used on track or recoverFill, and
 * nothing at all on quietBar or hairline.
 */
type Theme = 'light' | 'dark';
type Colours = Record<string, string | undefined>;

const design: Record<string, Record<Theme, string>> = JSON.parse(
  readFileSync(join(__dirname, '../../../docs/tokens.json'), 'utf8'),
).color;

/** The app keeps recover and recoverFill with the two retired bands today. In a group or on their own, both are fine. */
const inTheApp = (theme: Theme): Colours => {
  const own: object = { light, dark }[theme];
  const palette = own as Colours;
  const { band, bandFill } = own as { band?: Colours; bandFill?: Colours };
  return {
    ...palette,
    recover: palette.recover ?? band?.recover,
    recoverFill: palette.recoverFill ?? bandFill?.recover,
    push: band?.push,
    pushFill: bandFill?.push,
    maintain: band?.maintain,
    maintainFill: bandFill?.maintain,
  };
};

const PAIRS: [text: string, surface: string][] = [
  ...['page', 'tone', 'card', 'lift', 'sheet', 'well', 'track', 'recoverFill'].map((s): [string, string] => ['ink', s]),
  ...['page', 'tone', 'card', 'lift', 'sheet', 'well'].map((s): [string, string] => ['muted', s]),
  ['onInk', 'ink'],
  ['onBand', 'recover'],
  // The plus on the + button, at rest and while it is pressed.
  ['page', 'ink'],
  ['page', 'press'],
];
/**
 * The green and amber of the day's call are retired, but a screen that has not moved over still puts text on them. They
 * are checked for as long as the app has them, and leave this test together with the colours.
 */
const RETIRED: [text: string, surface: string][] = [
  ['ink', 'pushFill'],
  ['ink', 'maintainFill'],
  ['onBand', 'push'],
  ['onBand', 'maintain'],
];
const USED = [...new Set(PAIRS.flat())];

/** WCAG 2 contrast ratio between two #RRGGBB colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Every pair under 4.5 to 1, in words. A colour the app does not have is named too. */
const tooFaint = (colours: Colours) =>
  [...PAIRS, ...RETIRED.filter(([, surface]) => colours[surface])].flatMap(([text, surface]) => {
    const [a, b] = [colours[text], colours[surface]];
    if (!a || !b) return [`the app has no colour "${a ? surface : text}"`];
    const ratio = contrast(a, b);
    return ratio >= 4.5 ? [] : [`${text} on ${surface} is ${ratio.toFixed(2)} to 1`];
  });

describe.each(['light', 'dark'] as const)('colours, %s', (theme) => {
  it('[QUAL-004] text is 4.5 to 1 or better on every surface it is used on', () => {
    expect(tooFaint(inTheApp(theme))).toEqual([]);
  });

  it('[QUAL-004] the text and surface colours are the ones the design was measured with', () => {
    const app = inTheApp(theme);
    const upper = (from: (name: string) => string | undefined) =>
      Object.fromEntries(USED.map((name) => [name, from(name)?.toUpperCase()]));
    expect(upper((name) => app[name])).toEqual(upper((name) => design[name]?.[theme]));
  });
});
