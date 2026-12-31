import { slips, words } from '../../../../src/domain/food/words';
import type { D1Database } from '../../d1';

import { listed, type ListRow } from './item';

/** How many foods an answer holds when the phone does not say. */
export const SHOWN = 25;
/** The best matches by words, which closeness, popularity and the check mark then put in order. */
const PICKED = 300;
/** More words than anybody types for one food. */
const MOST_WORDS = 8;
/** With fewer foods than this, the words are tried again more loosely (docs/specs/food.md, Speed). */
const ENOUGH = 3;
/** The shortest word that is read as a start cut too long, or as a slip (docs/specs/food.md, Search). */
const LONG_ENOUGH = 4;
/** A longer word would make a question of thousands of spellings. */
const LONGEST_SLIPPED = 15;

/** The typed words that can be looked for. */
const typedWords = (typed: string): string[] =>
  (
    typed
      .normalize('NFKC')
      // "Joe's" is looked up as "joe", which finds it written with and without the mark.
      .replace(/['’]s(?![\p{L}\p{N}])/giu, '')
      .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? []
  ).slice(0, MOST_WORDS);

/**
 * The words as a question to the word index, every one of which a food has to have. Each is quoted, so nothing typed is
 * read as part of the question. A word finds the words that start with it. One letter only finds itself, or "m and m"
 * would mean every word that starts with m, unless it is the last one: that is the word being typed. `also` is other
 * whole words that will do for one.
 */
const question = (typed: readonly string[], also: (word: string) => readonly string[] = () => []) =>
  typed
    .map((word, i) => {
      const own = word.length > 1 || i === typed.length - 1 ? `"${word}"*` : `"${word}"`;
      const others = also(word);
      return others.length ? `(${[own, ...others.map((other) => `"${other}"`)].join(' OR ')})` : own;
    })
    .join(' AND ');

/** Null when nothing typed can be looked for. */
export function wordQuery(typed: string): string | null {
  const found = typedWords(typed);
  return found.length ? question(found) : null;
}

/**
 * The index keeps the stem of a word, "chocol" for chocolate, so "chocola" starts no word in it. Each shorter start is
 * asked for as a whole word, which the index stems the same way. Only foods that do hold what was typed are kept.
 */
const startsOf = (word: string) =>
  Array.from({ length: Math.max(0, word.length - LONG_ENOUGH + 1) }, (_, i) => word.slice(0, i + LONG_ENOUGH - 1));

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];

/** Every spelling one slip away: a letter left out, added or wrong, or two neighbours swapped. */
function slippedFrom(word: string): string[] {
  if (word.length < LONG_ENOUGH || word.length > LONGEST_SLIPPED) return [];
  const found = new Set<string>();
  for (let i = 0; i <= word.length; i += 1) {
    const head = word.slice(0, i);
    const [first = '', second = '', ...rest] = word.slice(i);
    const tail = second + rest.join('');
    if (first) found.add(head + tail);
    if (second) found.add(head + second + first + rest.join(''));
    for (const letter of LETTERS) {
      found.add(head + letter + word.slice(i));
      if (first) found.add(head + letter + tail);
    }
  }
  found.delete(word);
  return [...found];
}

/** A word as the index reads it: small letters and no accents. */
const bare = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** A word, and its singular. */
const formsOfWord = (word: string) => [...new Set([bare(word), ...words(word)])];

const wordsOfFood = (row: ListRow) => {
  const text = [row.name, row.brand, row.aka].join(' ');
  return [...new Set([...(bare(text).match(/[\p{L}\p{N}]+/gu) ?? []), ...words(text)])];
};

/** How close one typed word comes to a food: 1 for the word itself, less for its start, 0.7 for one slip, else 0. */
function closest(typed: readonly string[], food: readonly string[], slipped: boolean): number {
  let best = 0;
  for (const form of typed) {
    for (const word of food) {
      if (word === form) return 1;
      if (word.startsWith(form)) best = Math.max(best, 0.8 + 0.15 * (form.length / word.length));
      else if (slipped && form.length >= LONG_ENOUGH && slips(form, word, 1) <= 1) best = Math.max(best, 0.7);
    }
  }
  return best;
}

// Weights: a word in the name counts most, then one in the brand, then one of the other words for the food.
const SEARCH = `SELECT f.*, hit.score FROM (
    SELECT rowid, bm25(foods_fts, 10, 5, 3) AS score FROM foods_fts WHERE foods_fts MATCH ?1 ORDER BY score LIMIT ${PICKED}
  ) hit JOIN foods f ON f.rowid = hit.rowid`;

type Hit = ListRow & { score: number };

/** Foods of the packaged list with every typed word, best first. Open Food Facts is for barcodes only. */
export async function searchList(db: D1Database, typed: string, limit: number) {
  const asked = typedWords(typed);
  if (!asked.length) return [];
  const forms = asked.map(formsOfWord);
  const found = new Map<string, { row: Hit; rank: number }>();

  /** `strict` takes what the index found. A looser question has to show that each word is really there. */
  const ask = async (query: string, pass: 'strict' | 'start' | 'slip') => {
    const { results } = await db.prepare(SEARCH).bind(query).all<Hit>();
    for (const row of results) {
      if (found.has(row.id)) continue;
      const food = wordsOfFood(row);
      const close = forms.map((form) => closest(form, food, pass === 'slip'));
      if (pass !== 'strict' && close.includes(0)) continue;
      // 0 in a strict find is a word the index matched by its stem, such as "canned" for "can".
      const sum = close.reduce((total, m, i) => total + (m || 0.8) * asked[i]!.length, 0);
      const letters = asked.reduce((total, word) => total + word.length, 0);
      // The weights of docs/specs/food.md, section C, beside how well the words fit (`score`, less is better).
      found.set(row.id, { row, rank: (60 * sum) / letters + 4 * row.popularity + 2 * row.confirmed - row.score });
    }
  };

  await ask(question(asked), 'strict');
  if (found.size < ENOUGH && asked.some((word) => word.length >= LONG_ENOUGH)) await ask(question(asked, startsOf), 'start');
  if (found.size < ENOUGH && asked.some((word) => slippedFrom(word).length)) await ask(question(asked, slippedFrom), 'slip');

  return [...found.values()]
    .sort((a, b) => b.rank - a.rank || a.row.id.localeCompare(b.row.id))
    .flatMap(({ row }) => listed(row) ?? [])
    .slice(0, limit);
}
