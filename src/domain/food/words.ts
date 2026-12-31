/** Words of a food's name against words somebody typed. docs/specs/food.md, section C, has the rules. */

/** Lower case, no accents or signs, and halves written out. */
export const plain = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f’']/g, '')
    .replace(/½/g, ' 1/2')
    .replace(/¼/g, ' 1/4')
    .replace(/¾/g, ' 3/4')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9.%/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Short forms, and other names for the same food. A map, because an object would answer to "constructor". */
const SAME = new Map([
  ['yoghurt', 'yogurt'],
  ['oj', 'orange juice'],
  ['pb', 'peanut butter'],
  ['evoo', 'olive oil'],
  ['chix', 'chicken'],
  ['veg', 'vegetable'],
  ['choc', 'chocolate'],
  ['capsicum', 'bell pepper'],
  ['courgette', 'zucchini'],
  ['sammich', 'sandwich'],
  ['bbq', 'barbecue'],
  ['pbandj', 'pbj'],
]);

/** Words that may be missing from the food's name. */
export const LOOSE: ReadonlySet<string> = new Set(
  'of the a an my some with and in on from large medium small big fresh plain cooked homemade'.split(' '),
);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(s|x|ch|sh|o)es$/.test(word)) return word.slice(0, -2);
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

export const words = (text: string): string[] =>
  plain(text)
    .split(' ')
    .filter(Boolean)
    .flatMap((word) => (SAME.get(word) ?? word).split(' '))
    .map(singular);

/** How many slips apart two words are. Two neighbours swapped are one slip. Far apart is 99. */
export function slips(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return 99;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  const at = (row: number[], j: number) => row[j] ?? 99;
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let least = Math.min(at(last, j) + 1, at(row, j - 1) + 1, at(last, j - 1) + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) least = Math.min(least, at(before, j - 2) + 1);
      row[j] = least;
    }
    before = last;
    last = row;
  }
  return at(last, b.length);
}

/** One typed word against one word of a food, from 0 (another word) to 1 (the same). */
export function closeness(typed: string, word: string): number {
  if (typed === word) return 1;
  if (word.startsWith(typed)) return 0.8 + 0.15 * (typed.length / word.length);
  if (typed.length < 4) return 0;
  if (word.includes(typed)) return 0.55;
  if (typed[0] !== word[0] && (typed[1] !== word[1] || typed.length < 6)) return 0;
  const max = typed.length >= 8 ? 2 : 1;
  const apart = slips(typed, word, max);
  if (apart <= max) return 0.8 - 0.1 * apart;
  // Still being typed, with a slip in the part that is there.
  const starts = [typed.length - 1, typed.length, typed.length + 1].map((n) => word.slice(0, n));
  return word.length > typed.length && starts.some((start) => slips(typed, start, 1) <= 1) ? 0.55 : 0;
}
