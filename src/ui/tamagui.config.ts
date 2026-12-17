import { media } from '@tamagui/config/v6-base';
import { createFont, createTamagui, createTokens } from 'tamagui';

import { dark, light, radius, size, space, type, type Palette } from './tokens';

/**
 * Tamagui config built only from tokens.ts. Screens never import Tamagui
 * directly: they use src/ui/kit, so the library can be swapped later without
 * touching a screen.
 */
const tokens = createTokens({
  color: {
    paperPage: light.page,
    paperCard: light.card,
    inkLight: light.ink,
    inkDark: dark.ink,
  },
  space: { ...space, true: space.m },
  size: { ...size, true: size.tap },
  radius: { ...radius, true: radius.l },
  zIndex: { 0: 0, 1: 100, 2: 200 },
});

const system = 'System';
const body = createFont({
  family: system,
  size: { small: type.small.fontSize, body: type.body.fontSize, value: type.value.fontSize, title: type.title.fontSize, true: type.body.fontSize },
  lineHeight: { small: type.small.lineHeight, body: type.body.lineHeight, true: type.body.lineHeight },
  weight: { regular: '400', strong: '600', true: '400' },
  letterSpacing: { title: type.title.letterSpacing, h2: type.h2.letterSpacing, true: 0 },
});

/** Telic names first, then the standard keys Tamagui components read. */
function theme(p: Palette) {
  return {
    page: p.page,
    card: p.card,
    ink: p.ink,
    muted: p.muted,
    hairline: p.hairline,
    track: p.track,
    bar: p.bar,
    push: p.band.push,
    maintain: p.band.maintain,
    recover: p.band.recover,
    background: p.page,
    backgroundHover: p.card,
    backgroundPress: p.track,
    backgroundFocus: p.card,
    color: p.ink,
    colorHover: p.ink,
    colorPress: p.ink,
    colorFocus: p.ink,
    borderColor: p.hairline,
    borderColorHover: p.hairline,
    borderColorPress: p.ink,
    borderColorFocus: p.ink,
    placeholderColor: p.muted,
    outlineColor: p.ink,
  };
}

export const config = createTamagui({
  tokens,
  themes: { light: theme(light), dark: theme(dark) },
  fonts: { body, heading: body },
  media,
  settings: { allowedStyleValues: 'somewhat-strict-web' },
});

export type AppConfig = typeof config;

declare module 'tamagui' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppConfig {}
}

