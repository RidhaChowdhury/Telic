import { BIKES, CLIMBS, doing, LIFTS, MOBILITY, rowOf, rowsOf, type Sport, wordsOf } from './person';

/** The person's sports on You, in their own order. The names are explained in person.ts. */
const titleOf = (...sports: readonly Sport[]) => rowOf('sports', { sports: doing(...sports) }).title;

it('[AVA-001] the sports stand in one line, the main one first', () => {
  expect(titleOf(CLIMBS, BIKES, LIFTS, MOBILITY)).toBe('Climbing, biking, lifting, mobility');
});

it('[AVA-001] another order stands in that order', () => {
  expect(titleOf(MOBILITY, LIFTS, BIKES, CLIMBS)).toBe('Mobility, lifting, biking, climbing');
});

it('[AVA-001] somebody with one sport reads that one alone', () => {
  expect(titleOf(CLIMBS)).toBe('Climbing');
});

it('[AVA-001] all 12 are there in their order, also long ones and those typed by hand', () => {
  const twelve = [
    ['custom:slackline', 'Slackline'],
    ['custom:underwater', 'Underwater rugby, Sunday'],
    ['custom:kolympi', 'Κολύμπι 🏊'],
    CLIMBS,
    ...Array.from({ length: 8 }, (_, i) => [`custom:game-${i}`, `Game ${8 - i}`] as const),
  ] as const;
  // Whether a name begins with a small letter behind a comma is not the point here.
  expect(titleOf(...twelve).toLowerCase()).toBe(twelve.map(([, name]) => name.toLowerCase()).join(', '));
});

it('[AVA-001] a sport is called what the person calls it', () => {
  expect(titleOf(['climb', 'Bouldering'])).toBe('Bouldering');
});

it('[AVA-001] somebody who does not lift reads nothing about lifting', () => {
  const page = rowsOf({ sports: doing(CLIMBS, BIKES) });
  expect(page.map(wordsOf).filter((text) => /\b(lift\w*|barbell|bench)\b/i.test(text))).toEqual([]);
});

it('[AVA-001] somebody who picked no sport reads what the row is for, and the name of no sport', () => {
  const row = rowOf('sports', { sports: [] });
  expect(wordsOf(row)).toMatch(/\b(sports?|train|what you do)\b/i);
  expect(wordsOf(row)).not.toMatch(/\b(climb|bik|lift|run|swim|mobility)/i);
  expect(row.needs).toBe('');
});
