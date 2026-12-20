import { type } from '../tokens';

/**
 * Tamagui 3 reads a bare number for lineHeight as a multiple of the font size
 * (like CSS), so lineHeight 38 on a 32 pt title became 1,216 pt and pushed
 * every screen off the bottom. Points always go in as "38px".
 */
export const px = (points: number) => `${points}px` as const;

/** Every variant states its line height and letter spacing, so nothing falls back to font-token defaults. */
export const TEXT = {
  largeTitle: {
    fontSize: type.largeTitle.fontSize,
    lineHeight: px(type.largeTitle.lineHeight),
    fontWeight: type.largeTitle.fontWeight,
    letterSpacing: type.largeTitle.letterSpacing,
  },
  title: {
    fontSize: type.title.fontSize,
    lineHeight: px(type.title.lineHeight),
    fontWeight: type.title.fontWeight,
    letterSpacing: type.title.letterSpacing,
  },
  label: { fontSize: type.h2.fontSize, lineHeight: px(type.h2.lineHeight), fontWeight: type.h2.fontWeight, letterSpacing: 0 },
  body: { fontSize: type.body.fontSize, lineHeight: px(type.body.lineHeight), letterSpacing: 0 },
  strong: {
    fontSize: type.bodyStrong.fontSize,
    lineHeight: px(type.bodyStrong.lineHeight),
    fontWeight: type.bodyStrong.fontWeight,
    letterSpacing: 0,
  },
  small: { fontSize: type.small.fontSize, lineHeight: px(type.small.lineHeight), letterSpacing: 0 },
  value: {
    fontSize: type.value.fontSize,
    lineHeight: px(type.value.lineHeight),
    fontWeight: type.value.fontWeight,
    letterSpacing: 0,
  },
} as const;

export type TextVariant = keyof typeof TEXT;
