import type { D1Database } from '../../d1';

import { listed, type ListRow } from './item';

/** How many foods an answer holds when the phone does not say. */
export const SHOWN = 25;
/** The best matches by words, which popularity and the check mark then put in order. */
const PICKED = 300;
/** More words than anybody types for one food. */
const MOST_WORDS = 8;

/**
 * The typed words as a question to the word index, or null when nothing in them can be looked for. Each word is quoted,
 * so nothing typed is read as part of the question. A word of two letters or more finds the words that start with it. One
 * letter only finds itself: "m and m" must not mean every word that starts with m.
 */
export function wordQuery(typed: string): string | null {
  const words = typed
    .normalize('NFKC')
    // "Joe's" is looked up as "joe", which finds it written with and without the mark.
    .replace(/['’]s(?![\p{L}\p{N}])/giu, '')
    .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
  if (!words) return null;
  return words
    .slice(0, MOST_WORDS)
    .map((word) => (word.length > 1 ? `"${word}"*` : `"${word}"`))
    .join(' ');
}

// Weights: a word in the name counts most, then one in the brand, then one of the other words for the food.
const SEARCH = `SELECT f.* FROM (
    SELECT rowid, bm25(foods_fts, 10, 5, 3) AS score FROM foods_fts WHERE foods_fts MATCH ?1 ORDER BY score LIMIT ${PICKED}
  ) hit JOIN foods f ON f.rowid = hit.rowid
  ORDER BY hit.score - 4 * f.popularity - 2 * f.confirmed, f.id LIMIT ?2`;

/** Foods of the packaged list with every typed word, best first. Open Food Facts is for barcodes only. */
export async function searchList(db: D1Database, typed: string, limit: number) {
  const query = wordQuery(typed);
  if (!query) return [];
  const { results } = await db.prepare(SEARCH).bind(query, limit).all<ListRow>();
  return results.flatMap((row) => listed(row) ?? []);
}
