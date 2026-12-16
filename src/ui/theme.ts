import { useColorScheme } from 'react-native';

import type { Band } from '@/domain/types';

/**
 * Warm paper and ink, one status hue per band. No gradients, no glow.
 * Every text colour here clears 4.5:1 on both page and card surfaces.
 * Band colours are never shown without the band's name next to them.
 */
const light = {
  page: '#F5F3EF',
  card: '#FFFFFF',
  ink: '#161616',
  muted: '#6B6760',
  hairline: '#E2DED7',
  track: '#ECE9E3',
  bar: '#161616',
  band: { push: '#2F7D4F', maintain: '#946010', recover: '#B5382C' } satisfies Record<Band, string>,
};

const dark: typeof light = {
  page: '#111110',
  card: '#1B1A19',
  ink: '#F2F0EC',
  muted: '#9A968F',
  hairline: '#2C2A28',
  track: '#262422',
  bar: '#F2F0EC',
  band: { push: '#5DB07C', maintain: '#D9A040', recover: '#E8766A' },
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 40 } as const;

export const type = {
  hero: { fontSize: 96, fontWeight: '600', letterSpacing: -4, fontVariant: ['tabular-nums'] },
  title: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5 },
  h2: { fontSize: 13, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
  body: { fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18 },
  value: { fontSize: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
} as const;

export const BAND_LABEL: Record<Band, string> = { push: 'Push', maintain: 'Maintain', recover: 'Recover' };
