import { media } from '@tamagui/config/v6-base';
// From core, not 'tamagui': the 'tamagui' wrapper throws in development unless radius
// and zIndex reuse size's key names, and these tokens use their own names on purpose.
import { createFont, createTamagui, createTokens } from '@tamagui/core';

import { dark, fontFamily, light, radius, size, space, type, type Palette } from './tokens';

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
  // No `true` keys: Tamagui 3 reserves them (dev builds throw on them, release builds mis-resolve).
  space,
  size,
  radius,
  zIndex: { 0: 0, 1: 100, 2: 200 },
});

const body = createFont({
  // No `face` map: every weight is loaded under one family, so `fontWeight` picks the file.
  family: fontFamily,
  size: {
    caption: type.caption.fontSize,
    small: type.small.fontSize,
    body: type.body.fontSize,
    value: type.value.fontSize,
    title: type.title.fontSize,
    call: type.call.fontSize,
    tileValue: type.tileValue.fontSize,
    largeTitle: type.largeTitle.fontSize,
    hero: type.hero.fontSize,
  },
  lineHeight: { small: type.small.lineHeight, body: type.body.lineHeight },
  weight: { regular: '400', medium: '500', strong: '600', bold: '700' },
  letterSpacing: { title: type.title.letterSpacing, none: 0 },
});

/** Telic names first, then the standard keys Tamagui components read. */
function theme(p: Palette) {
  return {
    page: p.page,
    card: p.card,
    tone: p.tone,
    lift: p.lift,
    ink: p.ink,
    onInk: p.onInk,
    muted: p.muted,
    hairline: p.hairline,
    track: p.track,
    bar: p.bar,
    sheet: p.sheet,
    well: p.well,
    dim: p.dim,
    push: p.band.push,
    maintain: p.band.maintain,
    recover: p.band.recover,
    pushFill: p.bandFill.push,
    maintainFill: p.bandFill.maintain,
    recoverFill: p.bandFill.recover,
    onBand: p.onBand,
    background: p.page,
    backgroundHover: p.tone,
    backgroundPress: p.track,
    backgroundFocus: p.tone,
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
