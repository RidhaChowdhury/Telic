import { placeForWorkout, rememberChoice } from '@/domain/places';

import { place, type Gym } from './gym';

/**
 * GYM-008, 009 and 010: which place a workout starts at. All of it is worked out on the phone:
 *
 *   placeForWorkout({ places, pins, choices, fix, last, picked, now }) -> { placeId, ask }
 *     pins      { placeId, lat, lon }[], the phone's own table `pins`
 *     choices   { placeA, placeB, chosen }[], the phone's own table `place_choices`
 *     fix       { lat, lon, accuracyM }, or null when Location is refused, off or silent
 *     last      the place of the last time a fix was good enough, or null
 *     picked    { placeId, at }: "I'm here", or a tap in the header. Its placeId is null for Any gear. Null: nothing was picked
 *     placeId   where the workout is. Null is any gear
 *     ask       the places of "Which one are you at?". Empty when there is nothing to ask. Until it is answered placeId is free
 *
 * The places are in the middle of an ocean. One step of 0.001 in latitude is 111 m.
 */
const [LAT, LON] = [10.5, -35.5];
const north = (metres: number, lat = LAT) => lat + metres / 111_195;
const NOW = '2026-12-30T18:00:00.000Z';

const HALL = place({ id: 'hall', name: 'Zottish Hall', usual: true });
const GARAGE = place({ id: 'garage', name: 'Zottish Garage', kind: 'home', usual: false });
const POOL = place({ id: 'pool', name: 'Zottish Pool', kind: 'pool', usual: false });
const PLACES = [HALL, GARAGE, POOL];
/** The garage and the pool are 100 m from each other, the hall is 20 km away. */
const PINS = [
  { placeId: 'hall', lat: north(20_000), lon: LON },
  { placeId: 'garage', lat: LAT, lon: LON },
  { placeId: 'pool', lat: north(100), lon: LON },
];
type When = Parameters<typeof placeForWorkout>[0];
const start = (over: Partial<When> = {}) =>
  placeForWorkout({ places: PLACES, pins: PINS, choices: [], fix: null, last: null, picked: null, now: NOW, ...over });
const fix = (lat: number, lon = LON, accuracyM = 15) => ({ lat, lon, accuracyM });
/** 140 m from the garage, 240 m from the pool. */
const BY_THE_GARAGE = fix(north(-140));
const BETWEEN = fix(north(50));
const AT_THE_USUAL = { placeId: 'hall', ask: [] };

describe('Location is refused', () => {
  it('[GYM-009] a workout starts at the usual place, and nothing is asked', () => {
    expect(start()).toEqual(AT_THE_USUAL);
  });

  it('[GYM-009] the place picked in the header is used instead', () => {
    expect(start({ picked: { placeId: 'garage', at: NOW } })).toEqual({ placeId: 'garage', ask: [] });
  });

  it('[GYM-009] Any gear can be picked too', () => {
    expect(start({ picked: { placeId: null, at: NOW } })).toEqual({ placeId: null, ask: [] });
  });

  it('[GYM-009] what was picked holds for 4 hours, and then it is the usual place again', () => {
    const picked = (at: string) => start({ picked: { placeId: 'garage', at } }).placeId;
    expect([picked('2026-12-30T14:01:00.000Z'), picked('2026-12-30T13:59:00.000Z')]).toEqual(['garage', 'hall']);
  });

  it('[GYM-009] a pick just before midnight still holds just after it', () => {
    const when = { picked: { placeId: 'garage', at: '2026-12-30T23:50:00.000Z' }, now: '2026-12-31T00:10:00.000Z' };
    expect(start(when).placeId).toBe('garage');
  });

  it('[GYM-009] without a usual place it is any gear', () => {
    expect(start({ places: [GARAGE, POOL] })).toEqual({ placeId: null, ask: [] });
    expect(start({ places: [], pins: [] })).toEqual({ placeId: null, ask: [] });
  });
});

describe('Location is allowed', () => {
  it('[GYM-010] a saved place within 150 m is where the workout is, with nothing to ask', () => {
    expect(start({ fix: BY_THE_GARAGE })).toEqual({ placeId: 'garage', ask: [] });
  });

  it('[GYM-010] a little further than 150 m from every place it is the usual one', () => {
    expect(start({ fix: fix(north(-165)) })).toEqual(AT_THE_USUAL);
  });

  it('[GYM-010] 150 m is as far to the east as to the north, also far from the equator', () => {
    const pins = [{ placeId: 'garage', lat: 60, lon: LON }];
    // At 60 degrees north, 0.002 to the east is 111 m and 0.004 is 222 m.
    expect(start({ pins, fix: fix(60, LON + 0.002) }).placeId).toBe('garage');
    expect(start({ pins, fix: fix(60, LON + 0.004) }).placeId).toBe('hall');
  });

  it('[GYM-010] a place without a pin is never where you are, and still can be the usual one', () => {
    expect(start({ pins: PINS.slice(1), fix: fix(north(20_000)) })).toEqual(AT_THE_USUAL);
  });

  it('[GYM-010] a fix that is off by more than 100 m changes nothing: it is the last place', () => {
    const vague = fix(LAT, LON, 120);
    expect(start({ fix: vague, last: 'pool' })).toEqual({ placeId: 'pool', ask: [] });
    expect(start({ fix: vague })).toEqual(AT_THE_USUAL);
  });

  it('[GYM-010] what the person picked wins from the fix', () => {
    expect(start({ fix: BY_THE_GARAGE, picked: { placeId: 'pool', at: NOW } })).toEqual({ placeId: 'pool', ask: [] });
  });
});

describe('two saved places within 150 m', () => {
  const asked = (over: Partial<When> = {}) => [...start({ fix: BETWEEN, ...over }).ask].sort();
  const chose = (chosen: string) => rememberChoice([], ['garage', 'pool'], chosen);

  it('[GYM-010] with no earlier choice it asks which one, and names only those two', () => {
    expect(asked()).toEqual(['garage', 'pool']);
  });

  it('[GYM-010] once answered it never asks again, also months later', () => {
    for (const chosen of ['garage', 'pool'])
      expect(start({ fix: BETWEEN, choices: chose(chosen), now: '2027-05-02T06:00:00.000Z' })).toEqual({
        placeId: chosen,
        ask: [],
      });
  });

  it('[GYM-010] remembers it in whatever order the two are saved', () => {
    const turned = { places: [...PLACES].reverse(), pins: [...PINS].reverse() };
    expect(start({ fix: BETWEEN, choices: chose('pool'), ...turned })).toEqual({ placeId: 'pool', ask: [] });
    expect(start({ fix: BETWEEN, choices: rememberChoice([], ['pool', 'garage'], 'pool') }).placeId).toBe('pool');
  });

  it('[GYM-010] another answer later takes the place of the first', () => {
    const choices = rememberChoice(chose('garage'), ['pool', 'garage'], 'pool');
    expect(choices).toHaveLength(1);
    expect(start({ fix: BETWEEN, choices }).placeId).toBe('pool');
  });

  it('[GYM-010] a choice between two others does not answer it', () => {
    expect(asked({ choices: rememberChoice([], ['garage', 'hall'], 'garage') })).toEqual(['garage', 'pool']);
  });

  it('[GYM-010] a usual place that is one of the two is asked about as well', () => {
    const places: Gym[] = [{ ...HALL, usual: false }, { ...GARAGE, usual: true }, POOL];
    expect(asked({ places })).toEqual(['garage', 'pool']);
  });
});

describe('a place that was removed', () => {
  const places = [HALL, POOL];

  it('[GYM-008] was picked last: the next workout is at the usual place', () => {
    expect(start({ places, picked: { placeId: 'garage', at: NOW } })).toEqual(AT_THE_USUAL);
  });

  it('[GYM-008] was the last one the phone saw: the next workout is at the usual place', () => {
    expect(start({ places, last: 'garage', fix: fix(LAT, LON, 900) })).toEqual(AT_THE_USUAL);
  });

  it('[GYM-008] is not found again by a pin that is left, and is not asked about', () => {
    expect(start({ places, fix: BY_THE_GARAGE })).toEqual(AT_THE_USUAL);
    expect(start({ places, fix: BETWEEN })).toEqual({ placeId: 'pool', ask: [] });
  });

  it('[GYM-008] was the answer to "Which one?": what is left is used', () => {
    const choices = rememberChoice([], ['garage', 'pool'], 'garage');
    expect(start({ places, choices, fix: BETWEEN })).toEqual({ placeId: 'pool', ask: [] });
  });
});
