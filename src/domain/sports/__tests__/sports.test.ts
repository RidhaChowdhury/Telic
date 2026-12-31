import { APPLE_DISTANCES, appleDistanceOf, appleTypeName, appleTypesOf } from '@/domain/sports';

it.each([
  ['climb', 'climbing'],
  ['tennis', 'tennis'],
  ['table-tennis', 'tableTennis'],
  ['football', 'americanFootball'],
  ['ultimate', 'discSports'],
  ['muay-thai', 'kickboxing'],
  ['crossfit', 'crossTraining'],
  ['hiit', 'highIntensityIntervalTraining'],
  ['triathlon', 'swimBikeRun'],
])('%s is saved as %s', (sport, type) => expect(appleTypesOf(sport)[0]).toBe(type));

it.each(['padel', 'custom:kubb', 'something new', 'constructor', ''])(
  '"%s" is not a sport Apple knows, so it is other',
  (sport) => expect(appleTypesOf(sport)).toEqual(['other']),
);

it('reads a name in words the same as a name from Apple', () => {
  expect(appleTypeName('Traditional strength training')).toBe('traditionalStrengthTraining');
  expect(appleTypeName('traditionalStrengthTraining')).toBe('traditionalStrengthTraining');
});

it('knows which distance belongs to a type, and that some have none', () => {
  expect(appleDistanceOf('rowing')).toBe('DistanceRowing');
  expect(appleDistanceOf('climbing')).toBeNull();
  expect(appleDistanceOf('toString')).toBeNull();
  expect(new Set(APPLE_DISTANCES).size).toBe(APPLE_DISTANCES.length);
});
