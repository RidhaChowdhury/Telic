import { type } from '../tokens';

/**
 * Tamagui 3 reads a bare number for lineHeight as a multiple of the font size
 * (like CSS), so lineHeight 38 on a 32 pt title became 1,216 pt and pushed
 * every screen off the bottom. Points always go in as "38px".
 */
export const px = (points: number) => `${points}px` as const;

/** The name tamagui.config.ts gives our one font family. */
export const FAMILY = 'body' as const;

/** A type role as Tamagui style props. The family is FAMILY, set once in Text. */
const role = <T extends (typeof type)[keyof typeof type]>(t: T) => ({
  fontSize: t.fontSize as T['fontSize'],
  lineHeight: px(t.lineHeight),
  fontWeight: t.fontWeight as T['fontWeight'],
  letterSpacing: t.letterSpacing as T['letterSpacing'],
  fontVariant: t.fontVariant,
});

/** Every variant states its line height and letter spacing, so nothing falls back to font-token defaults. */
export const TEXT = {
  hero: role(type.hero),
  score: role(type.score),
  readout: role(type.readout),
  largeTitle: role(type.largeTitle),
  title: role(type.title),
  liftName: role(type.liftName),
  call: role(type.call),
  tileValue: role(type.tileValue),
  value: role(type.value),
  rowTitle: role(type.rowTitle),
  body: role(type.body),
  strong: role(type.bodyStrong),
  label: role(type.h2),
  small: role(type.small),
  meta: role(type.meta),
  caption: role(type.caption),
  // The workout screen asks for `tabLabel` for its bar of lifts, and has to stay at 12. Its files belong to other
  // tasks, so the name stays theirs here, and the tab bar has `tabName`.
  tabLabel: role(type.liftTab),
  /** The tab bar only: the one text under 12. */
  tabName: role(type.tabLabel),
};

export type TextVariant = keyof typeof TEXT;
