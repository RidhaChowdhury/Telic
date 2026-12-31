/**
 * The packaged foods for our own database: USDA's Branded Foods, read by labels.mjs, named here by the loading rules
 * of docs/specs/food.md (section B) and written as SQL for the table `foods` (server/migrations/0005_foods.sql).
 */
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

import { addsUp, servingOf } from './labels.mjs';
import { ALSO, calledBy } from './products.mjs';

// ---------- what is usual ----------
const BRANDS = JSON.parse(readFileSync(fileURLToPath(new URL('./brands.json', import.meta.url)), 'utf8'));
const NATIONAL = new Set(BRANDS.national);
const STORES = new Set(BRANDS.stores);
const DAY = 86_400_000;

/**
 * How usual a product is, from 0 to 1. USDA publishes no count of what is sold or eaten, so this is our own guess from
 * what it does publish: whether the brand is one that is sold everywhere (brands.json, chosen by hand), how many times
 * the maker sent the label, in how many sizes it is sold, and whether it is still on the shelf. A short name goes
 * before a long one, since the plain kind of a product is the one that is typed.
 */
export function usualness({ brand, name, sent, sizes, seen, gone }, release) {
  const key = brand.toUpperCase();
  const known = NATIONAL.has(key) ? 0.5 : STORES.has(key) ? 0.2 : 0;
  const often = 0.15 * Math.min(1, Math.log2(sent) / 4) + 0.1 * Math.min(1, Math.log2(sizes) / 3);
  const fresh = (Date.parse(release) - Date.parse(seen)) / DAY < 4 * 365 ? 0.1 : 0;
  const plain = 0.15 / Math.max(1, name.split(' ').length - 1);
  return Math.round(Math.max(0, known + often + fresh + plain - (gone ? 0.2 : 0)) * 100) / 100;
}

// ---------- names ----------
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'per']);
const CAPITALS = new Set([
  'BBQ',
  'PB',
  'PB&J',
  'IPA',
  'USA',
  'US',
  'MCT',
  'BCAA',
  'XL',
  'DHA',
  'GMO',
  'NY',
  'BLT',
  'HFCS',
  'UHT',
  'II',
  'III',
  'V8',
  'RXBAR',
  'KIND',
  'IGA',
  'A&W',
  'YQ',
  'H-E-B',
  'OZ',
  'TV',
  'S&W',
]);
/** Short forms that makers send, in full. */
const FULL = {
  HNY: 'Honey',
  WHL: 'Whole',
  GRN: 'Grain',
  FRSTD: 'Frosted',
  FRTY: 'Fruity',
  CHOC: 'Chocolate',
  CHOCO: 'Choco',
  STRWBRY: 'Strawberry',
  STRAWB: 'Strawberry',
  CHKN: 'Chicken',
  CHS: 'Cheese',
  CHSE: 'Cheese',
  BTR: 'Butter',
  PNT: 'Peanut',
  VAN: 'Vanilla',
  ORG: 'Organic',
  RSTD: 'Roasted',
  SLTD: 'Salted',
  UNSLTD: 'Unsalted',
  SWT: 'Sweet',
  WHT: 'White',
  'W/': 'with',
  'W/O': 'without',
  GMILLS: '',
};
const titled = (word, first) => {
  const upper = word.toUpperCase();
  if (upper in FULL) return FULL[upper];
  if (CAPITALS.has(upper) || /^\d/.test(word)) return /^\d+[A-Z]+$/.test(word) ? word.toLowerCase() : upper;
  const small = word.toLowerCase();
  if (!first && SMALL.has(small)) return small;
  // A letter after a dash, a slash or "&" starts a word too, the one after an apostrophe does not: M&M's, Pop-Tarts. O'Brien is one word with two.
  return small
    .replace(/(^|[-/&(+."])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase())
    .replace(/^O'\p{L}(?=\p{L})/u, (both) => both.toUpperCase());
};
/** Words with capitals where a title has them. A name that has small letters already was written by hand and stays. */
export function titleCase(text) {
  const words = text.trim().split(/\s+/);
  if (/[a-z]{2}/.test(text)) return words.join(' ');
  return words
    .map((word, i) => titled(word, i === 0 || /[,:]$/.test(words[i - 1])))
    .filter(Boolean)
    .join(' ');
}

/** What it weighs and how many are in a box are not part of a name. */
const SIZE =
  /[\s,(-]*\b(\d+\s?x\s?)?\d*[.\d/]+[\s-]*(fl\.? ?oz|oz|ounces?|onz|lbs?|pounds?|g|gr|grams?|kg|ml|l|liters?|gal|gallons?|qt|pt|ct|cnt|count|pks?|packs?|pieces?|pcs)\b\.?.*$/i;
const COMPANY =
  /[\s,]+(inc|incorporated|incorpora|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|the|u\.?s\.?a?|sales|foods? co|north amer(ica)?|brands? co|usa operations|operations|holdings?|int|international|internationa)\b\.?/gi;
const plainText = (text) =>
  text
    .replace(/[®™©�]/g, '')
    .replace(/`/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Who makes it, in the words on the front of the package. */
export function brandOf({ brand, owner, text }, brands = new Set()) {
  const said = /^(n\/?a|none|not a branded item|unbranded|generic|no brand)$/i.test(brand) ? '' : plainText(brand);
  if (said) return titleCase(said.toUpperCase());
  // Older rows have no brand of their own, but begin their description with it.
  const [first = ''] = text.split(',');
  if (text.includes(',') && brands.has(first.trim().toUpperCase())) return titleCase(first.trim().toUpperCase());
  const company = plainText(owner)
    // Some makers send their number with the name: "Company-0049000000016".
    .replace(/-\d{8,}$/, '')
    .replace(/\(.*$/, '')
    .replace(COMPANY, '')
    .replace(/[\s,.&/]+$/, '')
    .trim();
  return titleCase(company.toUpperCase());
}

/** The name without the brand in front, the size behind, and a flavour said twice: "Orange juice, orange". */
export function nameOf(text, brand) {
  let said = plainText(text);
  // One word alone is not a name: "Snickers egg" keeps its brand.
  const front = (what) =>
    what && said.toUpperCase().startsWith(what.toUpperCase()) && /^[\s,:-]+\S+\s+\p{L}/u.test(said.slice(what.length));
  // "HUNTS ketchup" from Hunt's.
  const before = [brand, brand.replaceAll("'", '')].find(front);
  if (before) said = said.slice(before.length).replace(/^[\s,:-]+/, '');
  const whole = said;
  said = said.replace(SIZE, '').replace(/\s+(each|family sz|family size)$/i, '');
  if (!/\p{L}{2}/u.test(said)) said = whole;
  const parts = said.split(/\s*,\s*/).filter(Boolean);
  while (parts.length > 1) {
    const last = parts.at(-1).toLowerCase();
    const before = ` ${parts.slice(0, -1).join(' ').toLowerCase()} `;
    if (!last.split(/[\s&]+/).every((word) => before.includes(word))) break;
    parts.pop();
  }
  const name = titleCase(parts.join(', '));
  return name.length > 120 ? `${name.slice(0, 120).replace(/[\s,]+\S*$/, '')}` : name;
}

/** The kind of food, where a label often leaves it out: "Crunchy peanut butter" from Clif is a bar. */
const KINDS = [
  [/^Snack, Energy & Granola Bars$/, 'bar, snack bar'],
  [/^(Cereal|Processed Cereal Products|Cereals Products.*Eat.*)$/, 'cereal'],
  [/^Soda$/, 'soda, soft drink'],
  [/^Canned Soup$/, 'soup, canned soup'],
  [/^Other Soups$/, 'soup'],
  [/^Canned Tuna$/, 'canned tuna, tuna fish'],
  [/^Pizza$/, 'pizza, frozen pizza'],
  [/^Cookies & Biscuits$/, 'cookies'],
  [/^Yogurt$/, 'yogurt, yoghurt'],
  [/^Ice Cream & Frozen Yogurt$/, 'ice cream'],
  [/^Canned & Bottled Beans$/, 'canned beans'],
  [/^Cheese$/, 'cheese'],
  [/^Breads & Buns$/, 'bread'],
  [/^Pasta by Shape & Type$/, 'pasta'],
  [/^Crackers & Biscotti$|^Flavored Snack Crackers$/, 'crackers'],
  [/^Chewing Gum & Mints$/, 'gum'],
  [/^Sport Drinks$/, 'sports drink'],
  [/^Candy$/, 'candy'],
  [/^Chocolate$/, 'chocolate, candy'],
  [/^Plant Based Milk$/, 'plant milk'],
  [/^Salad Dressing & Mayonnaise$/, 'dressing'],
  [/^Frozen Patties and Burgers$/, 'burger, patty'],
];
export function akaOf(category, name, brand) {
  const has = `${name} ${brand}`.toLowerCase();
  const kind = KINDS.find(([group]) => group.test(category))?.[1];
  const other = [kind, ALSO[brand.toUpperCase()]]
    .filter(Boolean)
    .join(', ')
    .split(', ')
    .filter((word) => word && !has.includes(word));
  return other.length ? other.join(', ') : null;
}

// ---------- rows ----------
/** Makers mark what they no longer make in the name itself: "DISCONTINUED_", or "DISCO" before the brand. */
const isDropped = (text, brand) =>
  /\bdiscontinued(?![a-z])/i.test(text) ||
  text
    .replace(/[\s_]+/g, ' ')
    .toUpperCase()
    .startsWith(`DISCO ${brand.toUpperCase()}`);

/** One row of the table from one label, or null for one that is not listed. */
export function foodOf(label, brands) {
  const brand = brandOf(label, brands);
  if (isDropped(label.text, brand)) return null;
  const said = nameOf(label.text, brand);
  if (!/\p{L}{2}/u.test(said)) return null;
  const called = calledBy({ brand, name: said, per100: label.kcal });
  // "Cereal" alone is not what a box of Lucky Charms is called.
  const name =
    called ??
    (/^\S+$/.test(said) &&
    NATIONAL.has(brand.toUpperCase()) &&
    said.toUpperCase() !== brand.toUpperCase() &&
    !said.toUpperCase().startsWith(brand.toUpperCase())
      ? `${brand} ${said}`
      : said);
  const serving = servingOf(label);
  const of = (value, places) =>
    value === null || value < 0 ? null : Math.round(((value * serving.size) / 100) * 10 ** places) / 10 ** places;
  const has = { kcal: of(label.kcal, 0), protein: of(label.protein, 1), carbs: of(label.carbs, 1), fat: of(label.fat, 1) };
  return {
    id: `fdc:${label.id}`,
    name,
    brand: brand || null,
    aka: akaOf(label.category, name, brand),
    barcode: label.barcode,
    serving: serving.label,
    grams: serving.grams,
    ...has,
    famous: called !== null,
    per100: label.kcal,
    confirmed: serving.fits && !label.doubtful && addsUp(has) ? 1 : 0,
  };
}

/**
 * Every usable food, the most usual first. `most` keeps that many of them: first one of each product, then its other
 * sizes, so that a small list is not twenty boxes of the same cereal.
 */
export function packagedList({ labels, brands }, release, most = Infinity) {
  const foods = labels.flatMap((label) => {
    const food = foodOf(label, brands);
    return food ? [{ ...food, sent: label.sent, seen: label.seen, gone: label.gone }] : [];
  });
  // Cola and cola without sugar can have the same name on the label. Their calories tell them apart.
  const product = (food) => `${food.brand}|${food.name}|${food.famous ? '' : Math.round(food.per100 / 40)}`.toUpperCase();
  const sizes = new Map();
  for (const food of foods) sizes.set(product(food), (sizes.get(product(food)) ?? 0) + 1);
  for (const food of foods)
    food.popularity = food.famous ? 1 : usualness({ ...food, brand: food.brand ?? '', sizes: sizes.get(product(food)) }, release);
  const byUse = (a, b) => b.popularity - a.popularity || b.sent - a.sent || b.confirmed - a.confirmed || (a.id < b.id ? -1 : 1);
  foods.sort(byUse);
  const seen = new Set();
  const firsts = [];
  const others = [];
  for (const food of foods) (seen.has(product(food)) ? others : firsts).push(food) && seen.add(product(food));
  // Another size of the same thing is there for its barcode. In a search it goes behind the first.
  for (const food of others) food.popularity = Math.round(food.popularity * 50) / 100;
  return [...firsts, ...others].slice(0, most);
}

// ---------- SQL ----------
const ROWS_IN_A_STATEMENT = 200;
/** D1 takes no statement over 100 KB (developers.cloudflare.com/d1/platform/limits). */
export const LONGEST_STATEMENT = 100_000;
const text = (value) => (value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`);
const list = (values) => values.map(text).join(',');
const COLUMNS =
  'id,source,kind,name,brand,aka,barcode,serving_label,serving_g,kcal,protein_g,carbs_g,fat_g,confirmed,popularity,checked_at';
const values = (food, day) =>
  `(${[text(food.id), "'usda'", "'brand'", text(food.name), text(food.brand), text(food.aka), text(food.barcode), text(food.serving), food.grams ?? 'NULL', food.kcal, food.protein ?? 'NULL', food.carbs ?? 'NULL', food.fat ?? 'NULL', food.confirmed, food.popularity, text(day)].join(',')})`;

/**
 * SQL for some of the foods. It can be run again: what USDA had said of the same food or barcode goes first. A barcode
 * that a maker or a chain gave us themselves stays theirs.
 */
export function sqlOf(foods, day) {
  const statements = [];
  for (let i = 0; i < foods.length; i += ROWS_IN_A_STATEMENT) {
    const some = foods.slice(i, i + ROWS_IN_A_STATEMENT);
    const codes = some.flatMap(({ barcode }) => barcode ?? []);
    statements.push(`DELETE FROM foods WHERE id IN (${list(some.map(({ id }) => id))});`);
    if (codes.length) statements.push(`DELETE FROM foods WHERE barcode IN (${list(codes)}) AND source = 'usda';`);
    statements.push(`INSERT OR IGNORE INTO foods (${COLUMNS}) VALUES\n${some.map((food) => values(food, day)).join(',\n')};`);
  }
  const long = statements.find((statement) => Buffer.byteLength(statement) > LONGEST_STATEMENT);
  if (long) throw new Error(`A statement of ${Buffer.byteLength(long)} bytes is over what D1 takes: ${long.slice(0, 80)}`);
  return `${statements.join('\n')}\n`;
}

/** The last part: foods of an older release that the new one no longer has. */
export const sqlForOld = (day) => `DELETE FROM foods WHERE source = 'usda' AND checked_at < ${text(day)};\n`;
