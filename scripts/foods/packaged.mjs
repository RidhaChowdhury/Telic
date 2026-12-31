/**
 * The packaged foods for our own database: USDA's Branded Foods, read as a stream, cleaned by the loading rules of
 * docs/specs/food.md (section B) and written as SQL for the table `foods` (server/migrations/0005_foods.sql).
 */
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

import { ALSO, calledBy } from './products.mjs';
import { readCsv } from './sources.mjs';

const KJ_PER_KCAL = 4.184;
/** USDA's ids. The two by Atwater's factors stand in for energy in a few rows that have no other. */
const NUTRIENTS = { 1008: 0, 2048: 1, 2047: 2, 1062: 3, 1003: 4, 1005: 5, 1004: 6 };
const SLOTS = 7;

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

// ---------- barcodes ----------
const checkOf = (digits) =>
  String((10 - ([...digits].reverse().reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 1 : 3), 0) % 10)) % 10);
const holds = (code) => checkOf(code.slice(0, -1)) === code.at(-1);

/**
 * A barcode as the server looks it up: digits only, with zeros in front up to 8, 12, 13 or 14. Codes of 11 digits came
 * without their check digit, so it is worked out. A code whose check digit is wrong can not be scanned: null.
 */
export function barcodeOf(text) {
  const digits = text.replace(/[\s.-]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const whole = digits.length === 11 && !holds(digits) ? digits + checkOf(digits) : digits;
  const bare = whole.replace(/^0+/, '');
  if (bare.length < 6 || bare.length > 14 || !holds(bare)) return null;
  return bare.padStart(
    [8, 12, 13, 14].find((length) => length >= bare.length),
    '0',
  );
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
  if (front(brand)) said = said.slice(brand.length).replace(/^[\s,:-]+/, '');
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

// ---------- servings ----------
const UNITS = {
  onz: 'oz',
  oza: 'fl oz',
  grm: 'g',
  mlt: 'ml',
  tbs: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tbsps: 'tbsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  pcs: 'pieces',
  pc: 'piece',
  ea: 'piece',
  pkg: 'package',
  cups: 'cups',
};
const PARTS = [
  [0.125, '1/8'],
  [0.25, '1/4'],
  [0.333, '1/3'],
  [0.375, '3/8'],
  [0.5, '1/2'],
  [0.625, '5/8'],
  [0.667, '2/3'],
  [0.75, '3/4'],
];
/** 1.33 is said as 1 1/3. A number that is no such part stays as it is. */
const asSaid = (text) => {
  const value = Number(text);
  const whole = Math.floor(value + 0.001);
  if (value - whole < 0.005) return String(whole);
  const part = PARTS.find(([size]) => Math.abs(value - whole - size) < 0.012)?.[1];
  return part ? [whole || '', part].filter(Boolean).join(' ') : String(Math.round(value * 100) / 100);
};

/** "0.25 cup | ABOUT" is "about 1/4 cup". Null for a text that names no amount of anything. */
export function householdServing(text) {
  const about = /\|\s*about/i.test(text);
  const said = plainText(text)
    .toLowerCase()
    .replace(/\|.*$/, '')
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/^per (container|bottle|can|package|pouch|bar)\b/, '1 $1')
    .replace(/^(\d*\.\d+|\d+\.\d*)/, asSaid)
    .replace(/\b[a-z]+\b\.?/g, (word) => UNITS[word.replace('.', '')] ?? word)
    .replace(/\bfl\.? ?oz\b\.?/, 'fl oz')
    .replace(/[\s,.]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const [, amount, unit] = /^(\d+(?:[.,]\d+)?(?: \d\/\d)?|\d\/\d)\s?([a-z].*)$/.exec(said) ?? [];
  if (!unit || unit.length > 40 || amount === '0' || /^(g|ml|serving|servings|x)\b/.test(unit)) return null;
  return `${about ? 'about ' : ''}${amount} ${unit}`;
}

const GRAMS = /^(g|grm|gm)$/i;
const MILLILITRES = /^(ml|mlt)$/i;
const DRUNK = /\b(fl oz|bottle|can|cup|glass|carton)\b/;
const trim = (value) => String(Math.round(value * 10) / 10);

/** The serving on the label as { label, size, grams }. `grams` is null for a drink, which is measured and not weighed. */
export function servingOf({ size, unit, household }) {
  const amount = Number(size);
  // The numbers are for 100 of either, so without a serving that is what is shown.
  if (!(amount > 0) || amount > 2500)
    return MILLILITRES.test(unit) ? { label: '100 ml', size: 100, grams: null } : { label: '100 g', size: 100, grams: 100 };
  const said = householdServing(household);
  // Other units (IU, MG, none) are slips of the maker for one of the two. The words beside them tell which.
  const drink = MILLILITRES.test(unit) || (!GRAMS.test(unit) && amount >= 100 && DRUNK.test(said ?? ''));
  if (!drink) return { label: said ?? `${trim(amount)} g`, size: amount, grams: Math.round(amount * 10) / 10 };
  return { label: said ? `${said} (${trim(amount)} ml)` : `${trim(amount)} ml`, size: amount, grams: null };
}

// ---------- numbers ----------
/** More than 20% and more than 20 kcal away from what protein, carbs and fat add up to (docs/specs/food.md). */
export const addsUp = ({ kcal, protein, carbs, fat }) => {
  if (protein === null || carbs === null || fat === null) return false;
  const off = Math.abs(4 * protein + 4 * carbs + 9 * fat - kcal);
  return !(off > 20 && off > 0.2 * kcal);
};

/** Kinds of food that can have no calories without saying so. */
const OFTEN_NOTHING =
  /water|tea|coffee|season|salt|spice|herb|gum|vinegar|mustard|sweetener|sugar|pickle|baking|sauce|relish|dressing|extract|additives|supplement/i;
/** What a label says when there is nothing in it. */
const SAYS_NOTHING =
  /\b(diet|zero|0 ?cal\w*|no[- ]cal\w*|calorie[- ]free|sugar[- ]?free|sugarfree|no sugar|unsweetened|seltzer|water|club soda|light|lite|tea|coffee|cold brew|stevia|sweetener|fresca|ultra|zevia|la ?croix|bubly)\b/i;

/**
 * What 100 g or ml hold, or null when the energy is not known. Thousands of labels say 0 kcal for plain cola and candy:
 * nobody filled it in. That is unknown, not zero, unless the label also says that it has no calories.
 */
export function energyOf([kcal, specific, general, kj, protein, carbs, fat], said) {
  const known = kcal ?? specific ?? general ?? (kj === null ? null : kj / KJ_PER_KCAL);
  if (known === null || known < 0) return null;
  if (known > 0) return known;
  const holds = 4 * (protein ?? 0) + 4 * (carbs ?? 0) + 9 * (fat ?? 0);
  return holds <= 20 && (SAYS_NOTHING.test(`${said.brand} ${said.text}`) || OFTEN_NOTHING.test(said.category)) ? 0 : null;
}

/** One row of the table from one label, or null for one that can not be used. */
export function foodOf(label, brands) {
  const energy = energyOf(label.nutrients, label);
  if (energy === null) return null;
  const brand = brandOf(label, brands);
  const said = nameOf(label.text, brand);
  if (!/\p{L}{2}/u.test(said)) return null;
  const called = calledBy({ brand, name: said, per100: energy });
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
  const [, , , , protein, carbs, fat] = label.nutrients;
  const of = (value, places) =>
    value === null || value < 0 ? null : Math.round(((value * serving.size) / 100) * 10 ** places) / 10 ** places;
  const has = { kcal: of(energy, 0), protein: of(protein, 1), carbs: of(carbs, 1), fat: of(fat, 1) };
  // Nothing holds more than fat does. The numbers for a serving are then still the label's, but its weight is not.
  const possible = energy <= 905 && (protein ?? 0) + (carbs ?? 0) + (fat ?? 0) <= 105;
  return {
    id: `fdc:${label.id}`,
    name,
    brand: brand || null,
    aka: akaOf(label.category, name, brand),
    barcode: label.barcode,
    serving:
      possible || serving.grams === null || serving.label === '100 g'
        ? serving.label
        : (householdServing(label.household) ?? '1 serving'),
    grams: possible ? serving.grams : null,
    ...has,
    famous: called !== null,
    per100: energy,
    confirmed: possible && addsUp(has) ? 1 : 0,
  };
}

// ---------- reading ----------
/** The newest label of each barcode that says its energy, with how many times one was sent. */
export async function readLabels(archive) {
  let numbers = new Float64Array(SLOTS * 3_000_000).fill(NaN);
  await readCsv(archive, 'food_nutrient.csv', ['fdc_id', 'nutrient_id', 'amount'], (id, nutrient, amount) => {
    const slot = NUTRIENTS[nutrient];
    if (slot === undefined || amount === '') return;
    const at = Number(id) * SLOTS + slot;
    if (at >= numbers.length) {
      const more = new Float64Array(Math.max(at + SLOTS, numbers.length * 1.5)).fill(NaN);
      more.set(numbers);
      numbers = more;
    }
    numbers[at] = Number(amount);
  });
  const nutrientsOf = (id) =>
    Array.from({ length: SLOTS }, (_, slot) => numbers[id * SLOTS + slot] ?? NaN).map((value) =>
      Number.isNaN(value) ? null : value,
    );

  // Only what a label says tells whether 0 kcal is meant. The texts are in another file than the barcodes.
  const zeros = new Map();
  await readCsv(
    archive,
    'food.csv',
    ['fdc_id', 'description'],
    (fdc, text) => numbers[Number(fdc) * SLOTS] === 0 && zeros.set(Number(fdc), text),
  );

  const newest = new Map();
  const brands = new Set();
  const columns = [
    'fdc_id',
    'brand_owner',
    'brand_name',
    'gtin_upc',
    'serving_size',
    'serving_size_unit',
    'household_serving_fulltext',
    'branded_food_category',
    'modified_date',
    'available_date',
    'market_country',
    'discontinued_date',
  ];
  await readCsv(
    archive,
    'branded_food.csv',
    columns,
    (fdc, owner, brand, gtin, size, unit, household, category, modified, available, country, gone) => {
      if (country && country !== 'United States') return;
      if (brand) brands.add(brand.toUpperCase());
      const id = Number(fdc);
      const barcode = barcodeOf(gtin);
      const key = barcode ?? (gtin || fdc);
      const before = newest.get(key);
      const sent = (before?.sent ?? 0) + 1;
      const nutrients = nutrientsOf(id);
      const age = `${available} ${modified} ${fdc.padStart(9, '0')}`;
      if (
        energyOf(nutrients, { brand, category, text: zeros.get(id) ?? '' }) === null ||
        (before && before.age && before.age > age)
      ) {
        if (before) before.sent = sent;
        else newest.set(key, { sent });
        return;
      }
      newest.set(key, {
        id,
        owner,
        brand,
        barcode,
        size,
        unit,
        household,
        category,
        seen: available || modified,
        gone: gone !== '',
        age,
        sent,
        nutrients,
        text: '',
      });
    },
  );
  const labels = new Map();
  for (const label of newest.values()) if (label.age) labels.set(label.id, label);
  newest.clear();
  await readCsv(archive, 'food.csv', ['fdc_id', 'description'], (fdc, text) => {
    const label = labels.get(Number(fdc));
    if (label) label.text = text;
  });
  return { labels: [...labels.values()], brands };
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
