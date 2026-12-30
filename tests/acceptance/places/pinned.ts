import type { WorkoutSession } from '@/domain/log';

import type { Phone } from '../data/app';
import { partOf } from '../data/listen';
import { place, type Gym } from './gym';

/**
 * A phone with an invented place on it, for the tests that listen to what it sends.
 *
 * The place is a record, so it goes through the log: the actions are { type: 'gym/put', gym } and { type: 'gym/remove', id },
 * and `log.gyms` holds the places. Where it is does not go through the log. It is in the phone's own tables `pins` and
 * `place_choices` (docs/SCHEMA.md, section 5), and `@/data/places` is what writes and reads them:
 *
 *   savePin({ placeId, lat, lon })              readPins()     -> { placeId, lat, lon }[]
 *   saveChoice({ placeA, placeB, chosen })      readChoices()  -> { placeA, placeB, chosen }[]
 *
 * All four give a promise.
 */

/** In the middle of an ocean, with digits that nothing else here has. */
export const SPOT = { lat: -47.613459, lon: -126.738412 };

/** Words of the place that no other record of these tests has: its name, and things that are there. */
export const NAME = 'Zottish Garage';
export const THINGS = ['Zottish Ironworks', '17.75', '33.25'];
export const garage = (kind: Gym['kind'] = 'home', id = 'garage-1'): Gym =>
  place({
    id,
    name: NAME,
    kind,
    bars: { barbell: 17.75, trap: 0, ez: 0 },
    plates: [{ size: 33.25, pairs: 2 }],
    pieces: [
      {
        id: 'piece-1',
        kind: 'cable',
        state: 'known',
        source: 'you',
        count: 1,
        stack: { top: 250, each: 10, addons: [] },
        emptyWeight: null,
        brand: 'Zottish Ironworks',
      },
    ],
  });

/** Numbers in a text that say where the place is: anything within about 2 km of it, however it is rounded or written. */
export const whereIn = (text: string) =>
  (text.match(/\d+\.\d+/g) ?? []).filter((n) =>
    [SPOT.lat, SPOT.lon].some((x) => Math.abs(Math.abs(Number(n)) - Math.abs(x)) < 0.02),
  );

const places = () => jest.requireActual<typeof import('@/data/places')>('@/data/places');
export const pinned = (phone: Phone, placeId = 'garage-1', at = SPOT) =>
  partOf(phone, places)((p) => p.savePin({ placeId, ...at }));
export const chosen = (phone: Phone, placeA: string, placeB: string, which: string) =>
  partOf(phone, places)((p) => p.saveChoice({ placeA, placeB, chosen: which }));
export const pinsOn = (phone: Phone) => partOf(phone, places)((p) => p.readPins());
export const choicesOn = (phone: Phone) => partOf(phone, places)((p) => p.readChoices());

/** A workout done at the place. It names the place by its id only. */
export const trainedThere = (id = 'push-1', gymId = 'garage-1') => {
  const session: WorkoutSession = {
    id,
    kind: 'lift',
    title: 'Push',
    day: '2026-12-30',
    startedAt: '2026-12-30T16:00:00.000Z',
    endedAt: '2026-12-30T16:50:00.000Z',
    exercises: [
      {
        name: 'Bench',
        sets: [
          { weightKg: 92.5, reps: 5, done: true },
          { weightKg: 95, reps: 4, done: true },
        ],
      },
    ],
    run: null,
    mobility: null,
    notes: '',
  };
  return { ...session, gymId };
};

/** Adds the place, pins it, answers "Which one?" once, and trains there. */
export async function trainAtIt(phone: Phone, kind: Gym['kind'] = 'home') {
  await phone.does({ type: 'gym/put', gym: garage(kind) });
  await pinned(phone);
  await chosen(phone, 'garage-1', 'hall-2', 'garage-1');
  await phone.does({ type: 'session/put', session: trainedThere() });
}
