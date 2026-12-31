import { G_PER_OZ } from './amount';
import { cutLine, typedAmount, type TypedAmount } from './typed';
import { closeness, LOOSE, plain, words } from './words';

/**
 * Food search on the phone: words, amounts, typos and order. docs/specs/food-search/engine.js is the reference, and
 * __tests__/search.test.ts holds this to it. docs/specs/food.md, section C, has the same rules in words.
 */

/** A food as the list holds it. The names are short because thousands of these ship with the app. */
export interface SearchFood {
  /** Name. What stands before the first comma counts most. */
  readonly n: string;
  /** Brand or restaurant. */
  readonly b?: string;
  /** Other words people use for it. */
  readonly aka?: string;
  /** Its own unit, such as "cup" or "g", and the grams in one. 0 when nobody weighed it. */
  readonly u: string;
  readonly g: number;
  /** How many of them are usually eaten. */
  readonly q: number;
  /** How often this person logs it, 0 to 1. */
  readonly mine?: number;
  /** How often everyone does, 0 to 1. */
  readonly pop?: number;
  /** 'ok' = confirmed numbers, 'est' = an estimate. */
  readonly mark?: string;
  /** From the list of brands and restaurants. */
  readonly net?: boolean;
}

interface Card {
  readonly id: string;
  readonly food: SearchFood;
  /** The words of the name before the comma, after it, of the brand and of `aka`, and neighbours typed as one word. */
  readonly head: readonly string[];
  readonly rest: readonly string[];
  readonly brand: readonly string[];
  readonly aka: readonly string[];
  readonly joined: readonly string[];
}

export interface FoodIndex {
  readonly cards: readonly Card[];
  /** Each word, and which cards have it. */
  readonly byWord: ReadonlyMap<string, readonly number[]>;
  /** Pairs already compared. The same words are typed again with every letter. */
  readonly compared: Map<string, Map<string, number>>;
}

export interface FoodResult {
  readonly id: string;
  readonly food: SearchFood;
  /** In the food's own unit: what is logged. */
  readonly quantity: number;
  /** What the row shows: grams or ounces when it was weighed that way, else `quantity` in the food's own unit. */
  readonly amount: number;
  readonly unit: string;
  /** Belongs in the first group, "Your foods". */
  readonly yours: boolean;
  readonly score: number;
}

export interface FoodPiece {
  /** The part of the line this food was typed in. */
  readonly text: string;
  /** Best first. Empty when nothing matches. */
  readonly results: readonly FoodResult[];
}

const GRAMS: Readonly<Record<string, number>> = { g: 1, kg: 1000, oz: G_PER_OZ, lb: 453.592 };
const ML: Readonly<Record<string, number>> = { ml: 1, l: 1000, cup: 240, tbsp: 15, tsp: 5, glass: 240 };
/** Units that say how much, not how many. "3 pieces" of these means nothing. */
const MEASURED = ['g', 'oz', 'cup', 'tbsp', 'tsp', 'container'];
const MOST = 2000;
/** Compared words are kept for this many typed words. */
const MOST_COMPARED = 60;
/** From here on, a typed word counts as this word of the food. */
const MEANT = 0.75;

function cardOf(id: string, food: SearchFood): Card {
  const [first = '', ...rest] = food.n.split(',');
  const head = words(first);
  return {
    id,
    food,
    head,
    rest: words(rest.join(' ')),
    brand: words(food.b ?? ''),
    aka: words(food.aka ?? ''),
    joined: head.slice(1).map((word, i) => `${head[i]}${word}`),
  };
}

/** Built once for a list of foods, so that a typed word meets each different word once and not every food. */
export function buildIndex(foods: Iterable<readonly [id: string, food: SearchFood]>): FoodIndex {
  const cards = [...foods].map(([id, food]) => cardOf(id, food));
  const byWord = new Map<string, number[]>();
  cards.forEach((card, i) => {
    for (const word of new Set([...card.head, ...card.rest, ...card.aka, ...card.brand, ...card.joined])) {
      const at = byWord.get(word);
      if (at) at.push(i);
      else byWord.set(word, [i]);
    }
  });
  return { cards, byWord, compared: new Map() };
}

function near({ compared }: FoodIndex, typed: string, word: string): number {
  let known = compared.get(typed);
  if (!known) {
    if (compared.size > MOST_COMPARED) compared.clear();
    known = new Map();
    compared.set(typed, known);
  }
  let m = known.get(word);
  if (m === undefined) {
    m = closeness(typed, word);
    known.set(word, m);
  }
  return m;
}

/** The cards that have every typed word. When none has, those that miss one. In the order of the list. */
function candidates(index: FoodIndex, typed: readonly string[]): number[] {
  const must = typed.filter((word) => !LOOSE.has(word));
  const asked = must.length ? must : typed;
  const hits = new Map<number, number>();
  for (const word of asked) {
    const found = new Set<number>();
    for (const [other, at] of index.byWord) if (near(index, word, other) > 0) at.forEach((i) => found.add(i));
    found.forEach((i) => hits.set(i, (hits.get(i) ?? 0) + 1));
  }
  const having = (n: number) => [...hits].filter(([, count]) => count >= n).map(([i]) => i);
  const all = having(asked.length);
  return (all.length || asked.length < 2 ? all : having(asked.length - 1)).sort((a, b) => a - b);
}

interface Match {
  readonly score: number;
  /** How well the typed words match, and how much of the main name was typed. 0 to 1. */
  readonly words: number;
  readonly covered: number;
  readonly mine: boolean;
}

/** Null when a typed word is not there, beyond the `misses` that are allowed, or when too little matches. */
function match(index: FoodIndex, card: Card, typed: readonly string[], misses: number): Match | null {
  const { food } = card;
  const hit = new Set<number>();
  let sum = 0;
  let length = 0;
  let missed = 0;
  for (const word of typed) {
    card.head.forEach((other, i) => {
      if (near(index, word, other) > 0.5) hit.add(i);
    });
    const best = Math.max(
      0,
      ...card.head.map((other) => near(index, word, other)),
      ...card.rest.map((other) => near(index, word, other) * 0.94),
      ...card.aka.map((other) => near(index, word, other) * 0.95),
      ...card.brand.map((other) => near(index, word, other) * 0.97),
      ...card.joined.map((other) => near(index, word, other) * 0.97),
    );
    if (!best) {
      if (LOOSE.has(word)) continue;
      missed += 1;
      if (missed > misses) return null;
    }
    sum += best * word.length;
    length += word.length;
  }
  const matched = length ? sum / length : 0;
  if (matched < 0.45) return null;

  const meant = (list: readonly string[], least: number) =>
    list.some((other) => typed.some((w) => near(index, w, other) >= least));
  const byAka = meant(card.aka, 0.8);
  const byBrand = meant(card.brand, MEANT);
  const covered = hit.size ? hit.size / card.head.length : byAka ? 0.6 : 0;
  const lastWord = hit.has(card.head.length - 1) || (byAka && !hit.size);
  const mainWord = lastWord ? 1 : hit.has(0) ? 0.7 : 0;
  const brandNotAsked = food.net && !byBrand && !(covered === 1 && card.head.length > 1);
  const mark = food.mark === 'ok' ? 1 : food.mark === 'est' ? 0.3 : 0.8;
  return {
    words: matched,
    covered,
    mine: !!food.mine && (mainWord > 0 || covered >= 0.5 || byBrand),
    score:
      (brandNotAsked ? -8 : 0) +
      60 * matched +
      15 * covered +
      10 * mainWord +
      12 * (food.pop ?? 0.5) +
      25 * (food.mine ?? 0) +
      4 * mark,
  };
}

/** The typed amount in the food's own unit. Null when it cannot be measured that way. */
function inOwnUnit(food: SearchFood, { n, unit }: TypedAmount): number | null {
  const usual = food.q || 1;
  const grams = GRAMS[unit];
  const ml = ML[unit];
  const ownMl = ML[food.u];
  // "2 chicken" is twice the usual, "200 chicken" is grams.
  if (!unit) return food.u === 'oz' || (food.u === 'g' && n < 15) ? n * usual : n;
  if (unit === food.u) return n;
  if (grams) return food.g ? (n * grams) / food.g : null;
  if (ml && ownMl) return (n * ml) / ownMl;
  if (unit === 'serving' || unit === 'bowl') return n * usual;
  if (['piece', 'glass', 'can', 'bottle'].includes(unit) && !MEASURED.includes(food.u)) return n;
  return null;
}

/** The amount of the row, and whether the typed one could be used. If not, the usual amount stands. */
function amountFor(food: SearchFood, typed: TypedAmount) {
  const asked = typed.n ? inOwnUnit(food, typed) : null;
  const fits = asked !== null && asked > 0 && asked <= MOST;
  const quantity = fits ? asked : food.q || 1;
  let unit = food.u;
  if (fits && GRAMS[typed.unit]) unit = typed.unit === 'oz' || typed.unit === 'lb' ? 'oz' : 'g';
  const amount = unit === food.u ? quantity : (quantity * food.g) / (GRAMS[unit] ?? 1);
  return { quantity, amount, unit, fits: fits || !typed.n };
}

/** `restaurant`: where an earlier food of the line is from. */
function searchPiece(index: FoodIndex, piece: string, restaurant: string, inLine: boolean): FoodResult[] {
  const amount = typedAmount(piece);
  const typed = words(amount.food);
  const among = candidates(index, typed);
  const go = (misses: number) =>
    among.flatMap((i) => {
      const card = index.cards[i];
      const m = card && match(index, card, typed, misses);
      if (!m) return [];
      const { fits, ...row } = amountFor(card.food, amount);
      let score = m.score;
      if (!fits) score -= 15;
      if (restaurant && card.food.b === restaurant) score += 14;
      // In a line, what you often eat may not stand in for something else: "chicken and rice" is no burrito bowl.
      if (inLine && m.covered < 0.5) score -= 25 * (card.food.mine ?? 0);
      const mayLead = m.mine && fits && (!inLine || m.covered >= 0.5);
      return [{ id: card.id, food: card.food, ...row, score, words: m.words, mayLead }];
    });
  let found = go(0);
  if (!found.length && typed.length > 1) found = go(1);
  const best = Math.max(0, ...found.map((r) => r.words));
  const rows = found
    .filter((r) => r.words >= best - 0.35)
    .sort((a, b) => b.score - a.score)
    .map(({ words: matched, mayLead, ...row }) => ({ ...row, yours: mayLead && matched >= best - 0.12 }));
  return [...rows.filter((r) => r.yours), ...rows.filter((r) => !r.yours)];
}

/** Whether a piece with "and" or "with" in it is one food, such as mac and cheese. */
const isOneFood = (index: FoodIndex) => (piece: string) => {
  const typed = words(plain(typedAmount(piece).food));
  if (typed.includes('pbj') || typed.includes('macaroni')) return true;
  return candidates(index, typed).some((i) => {
    const card = index.cards[i];
    if (!card || !/ (and|with) /.test(` ${plain(card.food.n)} `) || !match(index, card, typed, 0)) return false;
    const name = [...card.head, ...card.rest];
    return typed.every((word) => word === 'and' || word === 'with' || name.some((other) => near(index, word, other) >= 0.55));
  });
};

/** What a typed line means: a piece for each food in it, each with its results. */
export function searchLine(index: FoodIndex, line: string): FoodPiece[] {
  const pieces = cutLine(line, isOneFood(index));
  let restaurant = '';
  return pieces.map((text) => {
    const results = searchPiece(index, text, restaurant, pieces.length > 1);
    const first = results[0]?.food;
    if (first?.net && first.b) restaurant = first.b;
    return { text, results };
  });
}
