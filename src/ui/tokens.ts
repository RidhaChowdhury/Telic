import type { Band } from '@/domain/types';

/**
 * The single source of Telic's design tokens. Tokens are law: components take
 * colour, type, space, radius and size from here and nowhere else. The
 * Tamagui config (src/ui/tamagui.config.ts) and the legacy palette helpers in
 * theme.ts are both built from this file, so swapping the UI library never
 * touches a value.
 *
 * The design is "Almanac": flat tonal blocks on warm paper, one typeface, and
 * colour for one thing only, the day's call. No gradients, shadows or glow.
 * Text pairs clear 4.5:1 in both themes (src/ui/__tests__/contrast.test.ts);
 * muted text does not on `track` or a `bandFill`, so use ink there.
 * Band colours are never shown without the band's name next to them.
 */
export const light = {
  page: '#F5F3EF',
  /** A raised card with a hairline border. Rare: the default block is `tone`. */
  card: '#FFFFFF',
  /** The default block: a flat panel with no border and no shadow. */
  tone: '#ECE9E3',
  /** Controls that sit on a tone block. */
  lift: '#FFFFFF',
  ink: '#161616',
  /** Text on an ink fill. */
  onInk: '#F5F3EF',
  muted: '#6B6760',
  hairline: '#DDD8CF',
  /** The unfilled part of bars and progress segments. Not a surface for text. */
  track: '#D5D0C6',
  bar: '#161616',
  /** A sheet over the screen, the controls on it, and what dims the screen behind it. */
  sheet: '#F5F3EF',
  well: '#ECE9E3',
  dim: 'rgba(22, 22, 22, 0.42)',
  /** Behind exercise drawings, which are black on white in both themes. */
  picture: '#FFFFFF',
  /** Solid band colour: pills and the score marker. */
  band: { push: '#2F7D4F', maintain: '#946010', recover: '#B5382C' } satisfies Record<Band, string>,
  /** Background of a band block. Text on it is ink. */
  bandFill: { push: '#DCE9DF', maintain: '#F0E5C4', recover: '#F1D9D3' } satisfies Record<Band, string>,
  /** Text on a solid band colour. */
  onBand: '#FFFFFF',
};

export const dark: typeof light = {
  page: '#111110',
  card: '#1B1A19',
  tone: '#1B1A19',
  lift: '#2A2826',
  ink: '#F2F0EC',
  onInk: '#111110',
  muted: '#9A968F',
  hairline: '#2C2A28',
  track: '#3A3733',
  bar: '#F2F0EC',
  sheet: '#1B1A19',
  well: '#2F2D2A',
  dim: 'rgba(0, 0, 0, 0.62)',
  picture: '#FFFFFF',
  band: { push: '#5DB07C', maintain: '#D9A040', recover: '#E8766A' },
  bandFill: { push: '#1A2B20', maintain: '#2D2614', recover: '#311C19' },
  onBand: '#111110',
};

export type Palette = typeof light;

/** `gap` is the space between blocks. `hair` and `mark` are inside one small thing: two lines of a row, the marks of a lift's sets. `bar` is above the bar of lifts. */
export const space = { hair: 2, mark: 3, xs: 4, bar: 6, s: 8, gap: 10, m: 16, l: 24, xl: 40 } as const;

/** Blocks 14, primary button 12, other controls and chips 10, pills 6, progress segments 3. */
export const radius = { segment: 3, pill: 6, s: 8, m: 10, l: 12, card: 14, sheet: 20 } as const;

/** Minimum touch target is 44 points (Apple HIG). Icons sit inside it. */
export const size = {
  tap: 44,
  icon: 22,
  iconSmall: 18,
  tabBar: 56,
  logButton: 48,
  /** Primary button. */
  button: 54,
  /** Steppers. Other controls use `tap`. */
  control: 48,
  row: 48,
  /** The muted key at the start of a row. */
  rowKey: 44,
  pill: 24,
  segment: 6,
  /** The bar of lifts in a workout: a lift's tab, and the button before the first one. */
  liftTab: 62,
  liftTabHeight: 54,
  allLifts: 50,
  /** The How to button beside a lift's name. */
  howTo: 76,
  /** A row on a sheet with a second line. */
  sheetRow: 60,
  /** Recovery scale: line weight, cut-off tick, ring at your usual, dot at today. */
  rule: 2,
  tick: 12,
  ring: 12,
  dot: 16,
} as const;

/**
 * Figtree, loaded in src/ui/kit/fonts.ts. All four weights share this one family
 * name and `fontWeight` picks the file, on iOS as on web, so any text with this
 * family can use 400, 500, 600 or 700. It is not called plain "Figtree" because
 * iOS would then use its own list of that family's files instead of ours.
 * If the fonts fail to load, iOS uses the system font at the same weight.
 */
export const fontFamily = 'TelicFigtree';

/** The four weights. A type role carries its own: these are for one word that stands out in a line, such as today. */
export const weight = { regular: '400', medium: '500', strong: '600', bold: '700' } as const;

/** On every role: the family, and figures of equal width so numbers line up. */
const base = { fontFamily, fontVariant: ['tabular-nums'] } as const;

export const type = {
  /** The recovery score, the weight and reps readouts. iOS cuts off what stands above the line, so a lower one loses the tops of the figures. */
  hero: { ...base, fontSize: 84, lineHeight: 88, fontWeight: '700', letterSpacing: -3 },
  largeTitle: { ...base, fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.6 },
  title: { ...base, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  /** The lift's name at the top of its own screen. */
  liftName: { ...base, fontSize: 26, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4 },
  /** The day's sentence beside the score. */
  call: { ...base, fontSize: 24, lineHeight: 28, fontWeight: '600', letterSpacing: -0.3 },
  /** The big value in a tile. */
  tileValue: { ...base, fontSize: 32, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  value: { ...base, fontSize: 22, lineHeight: 28, fontWeight: '600', letterSpacing: 0 },
  body: { ...base, fontSize: 16, lineHeight: 22, fontWeight: '400', letterSpacing: 0 },
  bodyStrong: { ...base, fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: 0 },
  /** Block and field labels: sentence case, never tracked capitals. */
  h2: { ...base, fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0 },
  small: { ...base, fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
  /** Secondary lines, muted. */
  meta: { ...base, fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
  /** Under an icon or a tab's segments. */
  tabLabel: { ...base, fontSize: 12, lineHeight: 14, fontWeight: '600', letterSpacing: 0 },
  /** The smallest text: scale labels, changes. */
  caption: { ...base, fontSize: 12, lineHeight: 16, fontWeight: '500', letterSpacing: 0 },
} as const;
