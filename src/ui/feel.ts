import * as Haptics from 'expo-haptics';

// The web preview and a phone in Low Power Mode have no haptics. That is fine, so errors are dropped.
const quiet = (p: Promise<void>) => void p.catch(() => {});

/** Taps you feel, named by what happened. */
export const feel = {
  /** Something came up under your finger. */
  lifted: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** It passed a neighbour, or reached the trash. */
  passed: () => quiet(Haptics.selectionAsync()),
  /** It is gone. */
  removed: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
};
