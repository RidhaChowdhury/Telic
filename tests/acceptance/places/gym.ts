import type { BodyOf } from '@/contracts/records';
import type { Exercise } from '@/domain/lifting';
import type { WeightUnit } from '@/domain/log';
import { loadable, newPlace, PIECES } from '@/domain/places';

/**
 * Invented places, and what the rules about them are told. All of the rules are in `@/domain/places`, and a place is the
 * record Gym of the contract. Null is no place: any gear.
 *
 *   PIECES                                          the equipment list, each { id, name, ... }. `kind` of a Piece is such an id
 *   newPlace(places, { id, name, kind, unit })      -> the Gym of a place added by hand, beside the places there are
 *   loadable({ weight, unit }, exercise, place)     -> { weight, unit }: the nearest weight that loads there, in the place's unit
 *   platesAt(weight, exercise, place)               -> the plates of one side, heaviest first, in the place's unit
 *   unitAt(place, unit)                             -> the unit weights are shown in there. `unit` is the person's own
 *   available(exercise, place)                      -> whether the lift can be done there
 *   swapsAt(exercise, place, library)               -> what to do instead: lifts for the same muscle that can be done there
 *   trainAt(session, place, unit)                   -> the workout, moved to that place
 *   placeForWorkout(when)                           -> { placeId, ask }, explained in where.test.ts
 *   rememberChoice(choices, near, chosen)           -> the choices, with this answer to "Which one are you at?"
 *
 * From an exercise they read its id and its equipment, in the library's words. No name here belongs to a real place.
 */
export type Gym = BodyOf<'gym'>;
export type Piece = Gym['pieces'][number];
type Lift = Pick<Exercise, 'id' | 'equipment'>;

export const BENCH: Lift = { id: 'bench-press', equipment: 'barbell' };
export const SQUAT: Lift = { id: 'squat', equipment: 'barbell' };
export const HEX_BAR: Lift = { id: 'hex-bar-deadlift', equipment: 'trap_bar' };
export const EZ_CURL: Lift = { id: 'ez-bar-curl', equipment: 'ez_bar' };
export const HAMMER_CURL: Lift = { id: 'hammer-curl', equipment: 'dumbbell' };
export const PULL_UP: Lift = { id: 'weighted-pull-up', equipment: 'pull_up_bar' };
export const CABLE_FLY: Lift = { id: 'cable-fly', equipment: 'cable' };
export const LEG_PRESS: Lift = { id: 'leg-press', equipment: 'leg_press' };

type Plate = Gym['plates'][number];
/** As many as you need of each size. */
export const plenty = (...sizes: number[]): Plate[] => sizes.map((size) => ({ size, pairs: null }));
export const POUNDS = plenty(45, 35, 25, 10, 5, 2.5);
export const KILOS = plenty(25, 20, 15, 10, 5, 2.5, 1.25);
/** The home of the worked examples in docs/specs/gyms.md: it holds 340 lb at most. */
export const FEW: Plate[] = [
  { size: 45, pairs: 2 },
  { size: 25, pairs: 1 },
  { size: 10, pairs: 2 },
  { size: 5, pairs: 2 },
  { size: 2.5, pairs: 1 },
];

/** A place where only what a test names is there. */
export const place = (over: Partial<Gym> = {}): Gym => ({
  id: 'hall',
  name: 'Zottish Hall',
  kind: 'gym',
  listedId: null,
  unit: 'lb',
  usual: true,
  visitingUntil: null,
  facts: { len: null, lap: null, grade: null },
  bars: { barbell: 45, trap: 0, ez: 0 },
  plates: POUNDS,
  dumbbells: null,
  pieces: [],
  spotPlates: [],
  ...over,
});
export const KILO_HALL = place({
  id: 'kilo-hall',
  name: 'Zottish Kilo Hall',
  unit: 'kg',
  bars: { barbell: 20, trap: 0, ez: 0 },
  plates: KILOS,
});

/** Something in the equipment list, found by its name there. */
export function piece(name: RegExp, over: Partial<Piece> = {}): Piece {
  const known = PIECES.find((p) => name.test(p.name));
  if (!known) throw new Error(`The equipment list has nothing called ${name}`);
  return {
    id: `piece-${known.id}`,
    kind: known.id,
    state: 'known',
    source: 'you',
    count: 1,
    stack: null,
    emptyWeight: null,
    brand: null,
    ...over,
  };
}
export const cableTower = (over: Partial<Piece> = {}) => piece(/^cable tower/i, over);

/** A place as it is right after it was added, before anybody says what is there. */
export const added = (
  kind: Gym['kind'],
  over: { id?: string; name?: string; unit?: WeightUnit } = {},
  places: readonly Gym[] = [],
): Gym => newPlace(places, { id: `new-${kind}`, name: `Zottish ${kind}`, unit: 'lb', ...over, kind });

/** The nearest weight there, as a number in the place's unit. Asked in pounds unless a test says otherwise. */
export const at = (where: Gym | null, weight: number, exercise: Lift = BENCH, unit: WeightUnit = 'lb') =>
  loadable({ weight, unit }, exercise, where).weight;
