import { z } from 'zod';

import { DayKey, RecordId, ShortText, WeightUnit, list } from '../common';

/** From gyms/SPEC.md. Added by hand in release 1; the public list comes later and only fills `listedId`. */
export const PlaceKind = z.enum(['gym', 'home', 'work', 'hotel', 'park', 'pool', 'wall', 'track', 'court']);

const PairCount = z
  .number()
  .int()
  .min(1)
  .max(8)
  .nullable()
  .meta({ description: 'Pairs. Null = plenty. A size that is not listed is not there' });
const Size = z.number().positive().max(100);

/** A machine, rack, bench or anything else in the fixed equipment list. */
export const Piece = z
  .object({
    id: RecordId,
    /** Id in the app's equipment list. */
    kind: ShortText,
    /** guess: likely for this kind of place, used until denied. off: not here. */
    state: z.enum(['guess', 'known', 'broken', 'off']),
    source: z.enum(['guess', 'you', 'logged', 'crowd', 'list']),
    count: z.number().int().min(1).max(50),
    stack: z.object({ top: z.number().positive().max(500), each: Size, addons: list(Size, 6) }).nullable(),
    emptyWeight: z.number().min(0).max(200).nullable(),
    brand: ShortText.nullable(),
  })
  .meta({ id: 'Piece' });

/** Somewhere a person trains, and what is there. Weights are in the place's own unit, as printed on the plates. */
export const Gym = z
  .object({
    id: RecordId,
    name: z.string().min(1).max(40),
    kind: PlaceKind,
    /** Id in the public list. Null for a place added by hand. */
    listedId: z.string().max(100).nullable(),
    unit: WeightUnit,
    /** One at most. The first place becomes it; a visited one never does. */
    usual: z.boolean(),
    /** Set for a place used on a trip: the last day it counts. */
    visitingUntil: DayKey.nullable(),
    /** What other loggers read: pool length, lap length, climbing grades. */
    facts: z.object({
      len: z.enum(['25yd', '25m', '50m']).nullable(),
      lap: z.enum(['200m', '400m']).nullable(),
      grade: z.enum(['v', 'font']).nullable(),
    }),
    /** 0 = there is none. */
    bars: z.object({ barbell: z.number().min(0).max(100), trap: z.number().min(0).max(100), ez: z.number().min(0).max(100) }),
    plates: list(z.object({ size: Size, pairs: PairCount }), 20),
    dumbbells: z
      .object({ top: z.number().min(2).max(200), step: z.number().positive().max(10), missing: list(z.number(), 60) })
      .nullable(),
    pieces: list(Piece, 80),
    /** Plates that stay at one bench, rack or machine. They win over the place's own. */
    spotPlates: list(z.object({ spot: ShortText, sizes: list(Size, 20) }), 40),
  })
  .meta({ id: 'Gym', description: 'Never holds where the place is. The pin is in the phone-only table `pins`' });
