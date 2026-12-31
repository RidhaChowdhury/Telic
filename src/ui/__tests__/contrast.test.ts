import { dark, light, type Palette } from '../tokens';

/** WCAG 2 contrast ratio between two #RRGGBB colours. */
function contrast(a: string, b: string): number {
  const channel = (hex: string, at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const BANDS = ['push', 'maintain', 'recover'] as const;

const pairs = (p: Palette): [string, string, string][] => [
  ...(['page', 'card', 'tone', 'lift', 'sheet'] as const).flatMap((s): [string, string, string][] => [
    [`ink on ${s}`, p.ink, p[s]],
    [`muted on ${s}`, p.muted, p[s]],
  ]),
  ['ink on well', p.ink, p.well],
  ['onInk on ink', p.onInk, p.ink],
  // The plus on the + button, at rest and while it is pressed.
  ['page on ink', p.page, p.ink],
  ['page on press', p.page, p.press],
  ...BANDS.flatMap((b): [string, string, string][] => [
    [`ink on the ${b} fill`, p.ink, p.bandFill[b]],
    [`onBand on solid ${b}`, p.onBand, p.band[b]],
  ]),
];

describe('contrast', () => {
  it('measures the known extremes', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  describe.each([
    ['light', light],
    ['dark', dark],
  ] as const)('%s theme', (_name, palette) => {
    it.each(pairs(palette))('%s is at least 4.5:1', (_pair, text, surface) => {
      expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
    });
  });
});
