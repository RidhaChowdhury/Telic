import { plain } from './words';

/** Reads what somebody typed: the amount in it, and where one food ends and the next begins. */

const UNIT_WORDS = {
  g: 'g gr gram grams',
  kg: 'kg kilo kilos',
  oz: 'oz ounce ounces',
  lb: 'lb lbs pound pounds',
  ml: 'ml',
  l: 'l liter liters litre litres',
  cup: 'cup cups',
  tbsp: 'tbsp tbs tablespoon tablespoons',
  tsp: 'tsp teaspoon teaspoons',
  slice: 'slice slices',
  piece: 'piece pieces pc pcs',
  scoop: 'scoop scoops',
  can: 'can cans',
  bowl: 'bowl bowls',
  serving: 'serving servings portion portions',
  container: 'container containers tub tubs pot pots',
  bar: 'bar bars',
  bottle: 'bottle bottles',
  glass: 'glass glasses',
};
const UNITS = new Map(Object.entries(UNIT_WORDS).flatMap(([unit, said]) => said.split(' ').map((word) => [word, unit] as const)));
const NUMBER_WORDS: Record<string, string> = {
  half: '1/2',
  quarter: '1/4',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  twelve: '12',
  dozen: '12',
  couple: '2',
};

/** Longest first, so "grams" is not read as "g". */
const UNIT = [...UNITS.keys()].sort((a, b) => b.length - a.length).join('|');
const NUMBER = '(?:\\d+ \\d/\\d|\\d/\\d|\\d*\\.?\\d+)';
const SAID_NUMBER = new RegExp(`^(${Object.keys(NUMBER_WORDS).join('|')})\\b( of)?( (a|an)\\b)?`);
const AMOUNT_FIRST = new RegExp(`^(${NUMBER})(?![\\d%./])\\s*(?:x\\s+)?(?:(${UNIT})\\b)?\\s*(?:of\\s+)?(.+)$`);
const AMOUNT_LAST = new RegExp(`^(.*[a-z%].*?)\\s+x?\\s*(${NUMBER})(?![\\d%./])\\s*(${UNIT})?$`);
const NEXT_FOOD = new RegExp(`([a-z)])\\s+(?=${NUMBER}\\s*(?:(?:${UNIT})\\b)?\\s+(?!(?:${UNIT})\\b)[a-z]{2,})`, 'gi');

export interface TypedAmount {
  /** 0 when there is no amount. */
  readonly n: number;
  /** '' when only a number was typed. */
  readonly unit: string;
  /** What is left: the food. */
  readonly food: string;
}

/** A comma inside a number: "1,5" is one and a half, "1,000" is a thousand. Any other comma ends a food. */
const readCommas = (text: string) => text.replace(/\b([1-9]\d{0,2}),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2');

/** "1 1/2" is 1.5. */
const value = (text: string) =>
  text.split(' ').reduce((sum, part) => {
    const [n = 0, d] = part.split('/').map(Number);
    return sum + (d ? n / d : n);
  }, 0);

const unitOf = (word: string | undefined) => (word && UNITS.get(word)) || '';

/** "200g chicken", "chicken 200g", "eggs x2", "half a cup of oats". "2% milk" and "90% lean beef" have no amount. */
export function typedAmount(piece: string): TypedAmount {
  const text = plain(piece)
    .replace(/\bpb ?(and|n) ?j\b/, 'pbj')
    .replace(/^(a|an) (?=(half|quarter|couple|dozen)\b)/, '')
    .replace(/^half (a |an )?dozen\b/, '6')
    .replace(SAID_NUMBER, (_, word: string) => NUMBER_WORDS[word] ?? word)
    .replace(/^(a|an) (?=.)/, '1 ');
  const [, first, firstUnit, after] = AMOUNT_FIRST.exec(text) ?? [];
  // 7 up and 7 eleven are names.
  if (first && after && !/^(up|eleven)\b/.test(after)) return { n: value(first), unit: unitOf(firstUnit), food: after };
  const [, before, last, lastUnit] = AMOUNT_LAST.exec(text) ?? [];
  if (before && last) return { n: value(last), unit: unitOf(lastUnit), food: before };
  return { n: 0, unit: '', food: text };
}

/** Several foods in one line. "and" and "with" start the next food too, unless `isOneFood` knows the whole piece as one. */
export function cutLine(line: string, isOneFood: (piece: string) => boolean): string[] {
  return readCommas(line)
    .split(/[,+;\n]|\bplus\b/i)
    .flatMap((part) => part.replace(NEXT_FOOD, '$1\n').split('\n'))
    .flatMap((part) => (/\s(and|with)\s|&/i.test(part) && !isOneFood(part) ? part.split(/\s+(?:and|with)\s+|\s*&\s*/i) : [part]))
    .map((part) => part.trim())
    .filter((part) => /[a-z]/i.test(part));
}

/** A line with only calories in it: "450", "450 kcal", "300 cal 25p". Protein that was not typed is not known. */
export function caloriesOnly(line: string): { kcal: number; proteinG: number | null } | null {
  const text = plain(readCommas(line));
  const match = /^([1-9]\d{1,3})(?:\s*(?:k?cals?|calories)(?:\s+(\d{1,3})\s*g?\s*(?:p|pro|protein))?)?$/.exec(text);
  return match ? { kcal: Number(match[1]), proteinG: match[2] === undefined ? null : Number(match[2]) } : null;
}
