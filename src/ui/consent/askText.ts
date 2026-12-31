import { SWITCH_WORDING } from '@/domain/consent';

/**
 * The question for one kind that is asked by itself. A yes is stored with the version of its words, so a new text needs
 * a new version, and the test beside this file checks that.
 */
export const ASK_TEXT = {
  version: SWITCH_WORDING,
  kinds: {
    food_photo: {
      title: 'Food photos',
      what: 'The photo goes to our server, to Cloudflare for sorting and to Anthropic for reading, and is not kept.',
    },
    places: {
      title: 'Places you train',
      what: 'Their names and equipment go to Telic’s server with your backup. Never where they are: pins stay on this iPhone.',
    },
  },
  never: 'Never used for ads, sold or used to train AI models.',
  agree: 'Agree',
  notNow: 'Not now',
} as const;

export type AskedKind = keyof typeof ASK_TEXT.kinds;
export const isAsked = (kind: unknown): kind is AskedKind => typeof kind === 'string' && kind in ASK_TEXT.kinds;
