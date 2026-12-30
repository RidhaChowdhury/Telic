import { hevy, STRONG_HEAD, tryToRead } from './files';

/**
 * IMP-005: files with no workouts in them. A file that is no table at all is in
 * read-import.test.ts, and the words on the screen are in the flow accept/import.yml.
 */
it.each([
  ['a list of body weights', 'Date,Weight (lb)\n2026-12-01,172\n2026-12-08,171.4\n'],
  ['a food log', 'Date,Food,Calories,Protein (g)\n2026-12-01,Oats,320,11\n'],
  ['a file of Hevy with no workout yet', hevy([])],
  ['a file of Strong with no workout yet', `${STRONG_HEAD}\n`],
  ['a letter', 'Dear Ada,\nsee you on Monday.\n'],
  ['an empty file', ''],
])('[IMP-005] %s gives no workouts, and a reason', (_, text) => {
  expect(typeof tryToRead(text)).toBe('string');
});
