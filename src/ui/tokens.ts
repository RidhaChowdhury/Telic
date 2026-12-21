import type { Band } from '@/domain/types';

/**
 * The single source of Telic's design tokens. Tokens are law: components take
 * colour, type, space, radius and size from here and nowhere else. The
 * Tamagui config (src/ui/tamagui.config.ts) and the legacy palette helpers in
 * theme.ts are both built from this file, so swapping the UI library never
 * touches a value.
 *
 * Warm paper and ink, one status hue per band. No gradients, no glow.
 * Every text colour clears 4.5:1 on both page and card surfaces.
 * Band colours are never shown without the band's name next to them.
 */
export const light = {
  page: '#F5F3EF',
  card: '#FFFFFF',
  ink: '#161616',
  muted: '#6B6760',
  hairline: '#E2DED7',
  track: '#ECE9E3',
  bar: '#161616',
  /** Behind exercise drawings, which are black on white in both themes. */
  picture: '#FFFFFF',
  band: { push: '#2F7D4F', maintain: '#946010', recover: '#B5382C' } satisfies Record<Band, string>,
};

export const dark: typeof light = {
  page: '#111110',
  card: '#1B1A19',
  ink: '#F2F0EC',
  muted: '#9A968F',
  hairline: '#2C2A28',
  track: '#262422',
  bar: '#F2F0EC',
  picture: '#FFFFFF',
  band: { push: '#5DB07C', maintain: '#D9A040', recover: '#E8766A' },
};

export type Palette = typeof light;

export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 40 } as const;

/** Look A (Dec 20): grouped white cards on warm paper, 14 pt corners, no borders, no shadows. */
export const radius = { s: 8, m: 10, l: 12, card: 14, pill: 999 } as const;

/** Minimum touch target is 44 points (Apple HIG). Icons sit inside it. */
export const size = { tap: 44, icon: 22, iconSmall: 18, tabBar: 56, logButton: 48 } as const;

export const type = {
  hero: { fontSize: 96, fontWeight: '600', letterSpacing: -4, fontVariant: ['tabular-nums'] },
  largeTitle: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  /** Section and card labels: sentence case, never tracked capitals. */
  h2: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0 },
  body: { fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18 },
  value: { fontSize: 22, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
} as const;
