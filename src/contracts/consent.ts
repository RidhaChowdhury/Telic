import { z } from 'zod';

import { IsoTime, type Release } from './common';

/**
 * What a person can say yes to. Nothing leaves the phone without the yes that covers it, and the
 * server refuses data whose category has none. All are off until answered. The first group is one
 * screen, "Back up to Telic", with a switch per row (Settings > Privacy and data, `send.*`).
 */
export const CONSENTS = {
  training: {
    release: 'R1',
    asks: 'Training',
    covers: 'Sessions, sets, plans, workouts from Apple Health, settings and coach chat',
    when: 'backup screen',
  },
  food: { release: 'R1', asks: 'Food and water', covers: 'Food and water logs, your own foods, targets', when: 'backup screen' },
  recovery: {
    release: 'R1',
    asks: 'Sleep and recovery',
    covers: 'Daily scores, HRV, resting heart rate, sleep stages, steps, how you felt',
    when: 'backup screen',
  },
  body: {
    release: 'R1',
    asks: 'Weight and measures',
    covers: 'Weight, waist, body fat, height, sex, birth year, goal',
    when: 'backup screen',
  },
  heart: {
    release: 'R1.1',
    asks: 'Heart readings',
    covers: 'Heart rate, HRV and breathing readings through the day',
    when: 'backup screen',
  },
  coach: {
    release: 'R1',
    asks: 'The AI coach',
    covers:
      'Your messages, and the facts each answer needs, go to our server, to Cloudflare for sorting and to Anthropic for the answer',
    when: 'first coach message',
  },
  food_photo: {
    release: 'R1',
    asks: 'Food photos',
    covers: 'The photo goes to our server, to Cloudflare for sorting and to Anthropic for reading, and is not kept',
    when: 'first food photo',
  },
  places: {
    release: 'R1',
    asks: 'Places you train',
    covers: 'Their names and equipment. Never where they are: pins stay on this iPhone',
    when: 'first place added, if backup is on',
  },
  location: {
    release: 'R1.2',
    asks: 'Routes',
    covers: 'The line and points of runs, walks, hikes and rides',
    when: 'after the first route',
  },
  crew: {
    release: 'R1.1',
    asks: 'Crew',
    covers: 'Your name, scores, and the stats you choose, shown to the friends you choose',
    when: 'first time Crew opens',
  },
  photos: { release: 'LATER', asks: 'Progress photos', covers: 'The photos themselves', when: 'first progress photo' },
  medicine: { release: 'HELD', asks: 'Medicine', covers: 'Doses and how you felt', when: 'first medicine entry' },
  cycle: { release: 'HELD', asks: 'Cycle', covers: 'Cycle entries from Apple Health', when: 'first cycle entry' },
} as const satisfies Record<string, { release: Release; asks: string; covers: string; when: string }>;

export type ConsentKind = keyof typeof CONSENTS;
export const ConsentKind = z.enum(Object.keys(CONSENTS) as [ConsentKind, ...ConsentKind[]]).meta({ id: 'ConsentKind' });

export const Consent = z
  .object({
    kind: ConsentKind,
    granted: z.boolean(),
    /** When the person tapped, on their phone. */
    at: IsoTime,
    /** Version of the wording on the screen, e.g. "2027-01-05". The texts are kept in the repo. */
    wording: z.string().min(1).max(40),
  })
  .meta({ id: 'Consent' });
