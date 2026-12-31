import type { ConsentKind } from '@/contracts/consent';
import { SWITCH_WORDING } from '@/domain/consent';

/**
 * The words beside the switches under Sent to Telic. A yes is stored with their version, so a new text needs a new
 * version, and the test beside this file checks that. Each names only what the app sends today.
 */
export const PRIVACY_TEXT = {
  version: SWITCH_WORDING,
  rows: {
    training: { label: 'Training', detail: 'Workouts, sets, plans and training settings' },
    food: { label: 'Food and water', detail: 'Food and drinks you log' },
    recovery: { label: 'Sleep and recovery', detail: 'Recovery checks and how you felt' },
    body: { label: 'Weight and measures', detail: 'Goal, height, weight, sex and birth year' },
    food_photo: { label: 'Food photos', detail: 'A photo of a meal, sent to be read and not kept' },
    coach: { label: 'The AI coach', detail: 'Your messages and the facts each answer needs' },
    places: { label: 'Places you train', detail: 'Names and equipment, never where they are' },
  } satisfies Partial<Record<ConsentKind, { label: string; detail: string }>>,
  signedOut: 'Sign in first to send your logs. Until then they stay on this iPhone.',
  off: 'Switching one off removes Telic’s copy of it. It stays on this iPhone.',
  // The log is a file of the app, and Apple's own backup of the phone takes such files along.
  never: 'Never sold, never used for ads or to train models. An iCloud backup of this iPhone, if you use one, includes your log.',
} as const;
