import { useColorScheme } from 'react-native';

import type { Band } from '@/domain/types';

import { dark, light, type Palette } from './tokens';

/**
 * Palette helpers for screens that still use plain React Native styles.
 * Values live in tokens.ts; new UI should use the kit (src/ui/kit) instead.
 */
export { fontFamily, space, type, radius, size, weight } from './tokens';
export type { Palette } from './tokens';

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const BAND_LABEL: Record<Band, string> = { push: 'Push', maintain: 'Maintain', recover: 'Recover' };
