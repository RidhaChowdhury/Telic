import type { z } from 'zod';

import type { PlaceKind } from '@/contracts/entities/places';
import type { WorkoutSession } from '@/contracts/entities/training';
import type { BodyOf } from '@/contracts/records';

import type { Band, DayKey } from '../types';

export type Planned = BodyOf<'planned'>;
export type DayChoice = BodyOf<'day_choice'>;
export type Offer = NonNullable<Planned['offer']>;

/** Which screen was used first in a visit. A row of the phone's own table `opens`. */
export interface Open {
  readonly at: string;
  /** Minutes after local midnight. */
  readonly minute: number;
  readonly screen: string;
  readonly first: boolean;
  readonly dayKind: DayKind;
  readonly placeId: string | null;
}

/** A row of the phone's own table `place_cards`. */
export interface PlaceCard {
  /** '' for a card that was learned without a place. */
  readonly placeId: string;
  readonly card: string;
  /** To "Show this whenever you're here?". */
  readonly answer: 'yes' | 'no' | null;
  /** Visits in a row in which the card was shown and not touched. */
  readonly ignored: number;
  readonly at: string;
}

export type DayKind = 'training' | 'rest';

/** All that the rules of Today know. The same input always gives the same answer, and nothing here leaves the phone. */
export interface TodayInput {
  readonly now: Date;
  /** The main sport first. */
  readonly sports: BodyOf<'sports'>['sports'];
  /** Sessions of the plan, also those of other days. */
  readonly planned: readonly Planned[];
  /** Every choice that is stored, also those of other days. Of two about the same session the last one counts. */
  readonly choices: readonly DayChoice[];
  /** Saved workouts, for the name and length of one that is picked in place of the plan. */
  readonly saved?: readonly { readonly id: string; readonly name: string; readonly minutes: number | null }[];
  /** Workouts finished today. A saved one that was picked without a plan has no status of its own. */
  readonly finished?: readonly Pick<z.infer<typeof WorkoutSession>, 'program'>[];
  /** The usual time of each sport, in minutes after midnight. */
  readonly usualMin: Readonly<Record<string, number>>;
  readonly openSession: z.infer<typeof WorkoutSession> | null;
  readonly situations: readonly BodyOf<'situation'>[];
  /** The days a weekly check-in was opened. */
  readonly checkIns: readonly DayKey[];
  readonly pro: boolean;
  /** Null: there is no score. */
  readonly band: Band | null;
  /** 1 rough to 5 great. Null: not answered. */
  readonly feel: number | null;
  readonly healthConnected: boolean;
  /** The food that is usual at this hour, and whether that meal was logged today. Missing: there is none. */
  readonly usualFood?: { readonly logged: boolean } | null;
  readonly opens: readonly Open[];
  /** Null: location is off or denied, or the place is not known. */
  readonly place: { readonly id: string; readonly name: string; readonly kind: z.infer<typeof PlaceKind> } | null;
  readonly placeCards: readonly PlaceCard[];
  /** The card that a notification or a widget named, when the app was opened from one. */
  readonly openedFrom: { readonly card: string; readonly at: string } | null;
  /** Only the settings that were changed. */
  readonly settings: Readonly<Record<string, string | number | boolean>>;
}
