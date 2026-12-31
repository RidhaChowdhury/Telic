/**
 * The labels in USDA's Branded Foods: which can be believed, and which one of a barcode is used. Makers type these
 * numbers in themselves. The same product is there up to thirty times, with 0 kcal where nobody filled it in, with the
 * numbers of a serving where those of 100 g belong, and with the weight of the box as the serving.
 */
import { Buffer } from 'node:buffer';

import { readCsv } from './sources.mjs';

const KJ_PER_KCAL = 4.184;
/** USDA's ids. The two by Atwater's factors stand in for energy in a few rows that have no other. */
const NUTRIENTS = { 1008: 0, 2048: 1, 2047: 2, 1062: 3, 1003: 4, 1005: 5, 1004: 6 };
const SLOTS = 7;
/** One market under two names: what the makers send themselves since 2025 says US. */
const HERE = new Set(['', 'United States', 'US']);
/** Read from pages of web shops, not sent by the makers. One in five is a quarter or more away from the maker's own label. */
const NOT_THE_MAKER = 'Euromonitor';

// ---------- barcodes ----------
const checkOf = (digits) =>
  String((10 - ([...digits].reverse().reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 1 : 3), 0) % 10)) % 10);
const holds = (code) => checkOf(code.slice(0, -1)) === code.at(-1);

/**
 * Codes of 11 digits lost one. In front of a 0 nothing can be missing, so there it is the check digit: one in ten holds
 * without it by chance. Others that hold lost the 0 in front, except that a first digit of 6, 7 or 8 is as usual without.
 * Then nobody can tell, and no barcode is better than the one of another product.
 */
function whole(digits) {
  if (digits.length !== 11) return digits;
  if (digits.startsWith('0') || !holds(digits)) return digits + checkOf(digits);
  return /^[678]/.test(digits) ? '' : digits;
}

/** A barcode as the server looks it up: digits only, 8, 12, 13 or 14 of them. Null for one that can not be scanned. */
export function barcodeOf(text) {
  const digits = text.replace(/[\s.-]/g, '');
  if (!/^\d+$/.test(digits) || ![8, 11, 12, 13, 14].includes(digits.length)) return null;
  const bare = whole(digits).replace(/^0+/, '');
  if (bare.length < 6 || !holds(bare)) return null;
  return bare.padStart(
    [8, 12, 13, 14].find((length) => length >= bare.length),
    '0',
  );
}

// ---------- servings ----------
const UNITS = {
  onz: 'oz',
  oza: 'fl oz',
  grm: 'g',
  gram: 'g',
  grams: 'g',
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
  const full = Math.floor(value + 0.001);
  if (value - full < 0.005) return String(full);
  const part = PARTS.find(([size]) => Math.abs(value - full - size) < 0.012)?.[1];
  return part ? [full || '', part].filter(Boolean).join(' ') : String(Math.round(value * 100) / 100);
};

/** "0.25 cup | ABOUT" is "about 1/4 cup". Null for a text that names no amount of anything. */
export function householdServing(text) {
  const about = /\|\s*about/i.test(text);
  const said = text
    // A line end, as a spreadsheet writes it.
    .replace(/_x000D_/g, ' ')
    .replace(/[®™©�]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\|.*$/, '')
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/^per (?=\d)/, '')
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

/** What a measure holds in g or ml, and the most that weighs. Half a cup of peas is not 1 kg. */
const MEASURES = [
  ['tsp', 5, 12],
  ['tbsp', 15, 36],
  ['fl oz', 30, 45],
  ['oz', 30, 45],
  ['cup', 240, 420],
];
const MEASURED = /^(?:about )?(?:(\d+(?:\.\d+)?) )?(?:(\d)\/(\d) )?(tsp|tbsp|fl oz|oz|cup)s?\b/;
const measureOf = (said) => {
  const [, full, top, bottom, unit] = MEASURED.exec(said) ?? [];
  const amount = Number(full ?? 0) + (top ? Number(top) / Number(bottom) : 0);
  const [, holds, most] = MEASURES.find(([name]) => name === unit) ?? [];
  return holds && amount > 0 ? { holds: amount * holds, most: amount * most } : null;
};

const GRAMS = /^(g|grm|gm)$/i;
const MILLILITRES = /^(ml|mlt)$/i;
const DRUNK = /\b(fl oz|bottle|can|cup|glass|carton)\b/;
const trim = (value) => String(Math.round(value * 10) / 10);
/** Pure fat has 9 kcal in a gram, and a label may round up. */
const MOST_IN_A_GRAM = 9.05;
const ROUNDED = 5;
/** What is drunk by the glass has far less. The most is in feeding drinks, 2 kcal in a ml. */
const GLASS = 170;
const MOST_IN_A_GLASS = 2.1;

/**
 * The serving on the label as { label, size, grams, fits }. `grams` is null for a drink, which is measured and not
 * weighed. When the words and the weight can not both be right, the calories say which is: `kcal` is for 100.
 */
export function servingOf({ size, unit, household, kcal = 0 }) {
  const amount = Number(size);
  // The numbers are for 100 of either, so without a serving that is what is shown.
  if (!(amount > 0) || amount > 2500)
    return MILLILITRES.test(unit)
      ? { label: '100 ml', size: 100, grams: null, fits: true }
      : { label: '100 g', size: 100, grams: 100, fits: true };
  const words = householdServing(household);
  // Other units (IU, MG, none) are slips of the maker for one of the two. The words beside them tell which.
  const drink = MILLILITRES.test(unit) || (!GRAMS.test(unit) && amount >= 100 && DRUNK.test(words ?? ''));
  const measure = words && measureOf(words);
  const hasRoom = !measure || (kcal * amount) / 100 <= MOST_IN_A_GRAM * measure.holds + ROUNDED;
  const said = hasRoom ? words : null;
  if (measure && amount > measure.most) return { label: said, size: amount, grams: null, fits: false };
  if (!drink) return { label: said ?? `${trim(amount)} g`, size: amount, grams: Math.round(amount * 10) / 10, fits: true };
  return { label: said ? `${said} (${trim(amount)} ml)` : `${trim(amount)} ml`, size: amount, grams: null, fits: true };
}

// ---------- numbers ----------
const inside = ({ protein, carbs, fat }) => 4 * (protein ?? 0) + 4 * (carbs ?? 0) + 9 * (fat ?? 0);

/** More than 20% and more than 20 kcal away from what protein, carbs and fat add up to (docs/specs/food.md). */
export const addsUp = ({ kcal, protein, carbs, fat }) => {
  if (protein === null || carbs === null || fat === null) return false;
  const off = Math.abs(inside({ protein, carbs, fat }) - kcal);
  return !(off > 20 && off > 0.2 * kcal);
};

/** What a label says when there is nothing in it. */
const SAYS_NOTHING =
  /\b(diet|zero|0 ?cal\w*|no[- ]cal\w*|calorie[- ]free|sugar[- ]?free|sugarfree|no sugar(?! added)|unsweet(ened)?|seltzer|club soda|stevia|fresca|ultra|zevia|la ?croix|bubly)\b/i;
/** Kinds of food that often have none, so that nobody says it. Sweet tea and coffee with milk are of these kinds too. */
const OFTEN_NOTHING =
  /water|tea|coffee|season|salt|spice|herb|gum|vinegar|mustard|sweetener|sugar|pickle|baking|sauce|relish|dressing|extract|additives|supplement/i;
const MAY_BE_NOTHING = /\b(water|tea|coffee|cold brew|sweetener)\b/i;
const HAS_SOME = /\bsweet(ened)? (\S+ ){0,3}(tea|coffee)\b|\b(latte|mocha|cappuccino|frappe|half (&|and) half)\b/i;
const HAS_ENERGY =
  /\bsugars?\b(?! (free|alcohol))|\b(syrup|molasses|agave|dextrose|fructose|sucrose|maltodextrin|honey(?! (natural )?flavou?r)|milk(?! thistle)|cream(?! of tartar))\b/i;

/** The first three ingredients are most of it. Of what is in brackets only sugar counts: "tea (water, sugar)". */
function mostlyFood(ingredients, size) {
  const first = ingredients
    .replace(/^\s*ingredients?\s*:?\s*/i, '')
    .replace(/\([^)]*\)?|\[[^\]]*\]?/g, (part) => (/sugar|syrup/i.test(part) ? part.replace(/[,;]/g, ' ') : ' '))
    .split(/,|;/)
    .slice(0, 3)
    .findIndex((one) => HAS_ENERGY.test(one));
  // A pinch of a spice mix that begins with sugar has less than the 5 kcal that a label may call none.
  return first === 0 ? size > 1.2 : first > 0 && size > 6;
}

/**
 * What 100 g or ml hold, or null when the energy is not known. Thousands of labels say 0 kcal for plain cola, sweet tea
 * and candy: nobody filled it in. That is unknown, not zero, unless the label also says that it has no calories, or is
 * of a kind that often has none and lists nothing that has some.
 */
export function energyOf([kcal, specific, general, kj, protein, carbs, fat], said) {
  const known = kcal ?? specific ?? general ?? (kj === null ? null : kj / KJ_PER_KCAL);
  if (known === null || known < 0) return null;
  if (known > 0) return known;
  const has = inside({ protein, carbs, fat });
  if (has > 20) return null;
  const words = `${said.brand} ${said.text}`;
  if (SAYS_NOTHING.test(words)) return 0;
  if (!MAY_BE_NOTHING.test(words) && !OFTEN_NOTHING.test(said.category)) return null;
  const size = Number(said.size) > 0 ? Number(said.size) : 100;
  return (has * size) / 100 > 5 || HAS_SOME.test(words) || mostlyFood(said.ingredients ?? '', size) ? null : 0;
}

/** Whether a serving can hold what the label says it does. Nothing has more in it than its own weight. */
export function isPossible({ kcal, protein, carbs, fat, ...label }) {
  const { size, grams, label: said } = servingOf({ ...label, kcal });
  const drink = grams === null;
  // A syrup weighs more than water does.
  const weight = drink ? size * 1.45 : size;
  const most = drink && size >= GLASS ? MOST_IN_A_GLASS : MOST_IN_A_GRAM;
  return (
    said !== null &&
    (kcal * size) / 100 <= most * size + ROUNDED &&
    (((protein ?? 0) + (carbs ?? 0) + (fat ?? 0)) * size) / 100 <= weight + 1.5
  );
}

// ---------- one label of each barcode ----------
const FAR = Math.log(1.8);
const NEAR = Math.log(1.1);
const apart = (a, b) => (a === b ? 0 : Math.abs(Math.log(a / b)));
/** The same food with another weight beside it: the calories and all that is in it are off by one factor. */
function isScaled(a, b) {
  const times = a.kcal / b.kcal;
  if (!(apart(a.kcal, b.kcal) >= FAR)) return false;
  const pairs = ['protein', 'carbs', 'fat'].map((what) => [a[what] ?? 0, (b[what] ?? 0) * times]);
  return (
    // A label with next to nothing in it is most often a diet drink or a broth, and right.
    pairs.some(([x, y]) => x > 2 || y > 2) &&
    pairs.every(([x, y]) => Math.abs(x - y) <= Math.max(1.5 * Math.max(1, times), 0.12 * Math.max(x, y)))
  );
}

/**
 * The label to use of one barcode, from all of its labels that are possible, the newest first. That is the newest,
 * unless an older one says that its numbers are wrong. `usual` gives the calories that are in the middle of a category.
 */
export function pick(labels, usual = () => null) {
  const [newest, ...older] = labels;
  const often = ({ kcal }) => labels.filter((other) => apart(other.kcal, kcal) <= NEAR).length;
  const middle = usual(newest.category);
  const closer = (label) => middle !== null && apart(label.kcal, middle) < apart(newest.kcal, middle);
  const isRight = (label) => {
    if (2 * newest.kcal < inside(newest) - 20 && addsUp(label)) return true;
    if (often(label) < often(newest)) return false;
    if (newest.kcal === 0) return !newest.saysNothing && label.kcal >= 15;
    return isScaled(newest, label) && closer(label);
  };
  return older.find(isRight) ?? newest;
}

/** The median energy of each category that has enough foods to have one. */
function middles(foods) {
  const all = Map.groupBy(foods, ({ category }) => category);
  const middle = new Map();
  for (const [category, some] of all) {
    const kcal = some.map((food) => food.kcal).sort((a, b) => a - b);
    if (kcal.length >= 30) middle.set(category, Math.max(1, kcal[kcal.length >> 1]));
  }
  return (category) => middle.get(category) ?? null;
}

// ---------- reading ----------
/** A text of its own. One that was cut out of a file keeps all of the file around it in memory. */
const own = (text) => Buffer.from(text).toString();
const dayOf = (date) => Number(date.replaceAll('-', '')) || 0;

/** The energy and what is in each food, by USDA's id. Flat, since there are two million of them. */
async function readNumbers(archive) {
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
  return (id) =>
    Array.from({ length: SLOTS }, (_, slot) => numbers[id * SLOTS + slot] ?? NaN).map((value) =>
      Number.isNaN(value) ? null : value,
    );
}

/** One label of each barcode that says its energy, with how many times one was sent. */
export async function readLabels(archive) {
  const numbersOf = await readNumbers(archive);
  // Only what a label says tells whether 0 kcal is meant. The texts are in another file than the barcodes.
  const zeros = new Map();
  await readCsv(archive, 'food.csv', ['fdc_id', 'description'], (fdc, text) => {
    if (numbersOf(Number(fdc))[0] === 0) zeros.set(Number(fdc), own(text));
  });

  const sent = new Map();
  const brands = new Set();
  const categories = new Map();
  const columns = [
    'fdc_id',
    'brand_name',
    'gtin_upc',
    'serving_size',
    'serving_size_unit',
    'household_serving_fulltext',
    'branded_food_category',
    'modified_date',
    'available_date',
    'market_country',
    'data_source',
    'ingredients',
  ];
  await readCsv(
    archive,
    'branded_food.csv',
    columns,
    (fdc, brand, gtin, size, unit, household, category, modified, available, country, from, ingredients) => {
      if (!HERE.has(country) || from === NOT_THE_MAKER) return;
      if (brand) brands.add(brand.toUpperCase());
      const id = Number(fdc);
      const barcode = barcodeOf(gtin);
      const key = own(barcode ?? (gtin || fdc));
      if (!sent.has(key)) sent.set(key, { times: 0, barcode: barcode && key, labels: [] });
      const product = sent.get(key);
      product.times += 1;
      const numbers = numbersOf(id);
      const [, , , , protein, carbs, fat] = numbers;
      const text = zeros.get(id) ?? '';
      const kcal = energyOf(numbers, { brand, category, text, size, ingredients });
      if (kcal === null || !isPossible({ kcal, protein, carbs, fat, size, unit, household })) return;
      // One text for each category, not two million.
      if (!categories.has(category)) categories.set(own(category), own(category));
      product.labels.push({
        id,
        kcal,
        protein,
        carbs,
        fat,
        category: categories.get(category),
        saysNothing: kcal === 0 && SAYS_NOTHING.test(`${brand} ${text}`),
        available: dayOf(available),
        modified: dayOf(modified),
      });
    },
  );
  zeros.clear();

  const products = [...sent.values()].filter(({ labels }) => labels.length);
  for (const { labels } of products) labels.sort((a, b) => b.available - a.available || b.modified - a.modified || b.id - a.id);
  const usual = middles(products.map(({ labels }) => labels[0]));
  const chosen = new Map();
  for (const { times, barcode, labels } of products) {
    const { id, kcal, protein, carbs, fat, category } = pick(labels, usual);
    chosen.set(id, { id, barcode, sent: times, kcal, protein, carbs, fat, category });
  }

  await readCsv(
    archive,
    'branded_food.csv',
    [
      'fdc_id',
      'brand_owner',
      'brand_name',
      'serving_size',
      'serving_size_unit',
      'household_serving_fulltext',
      'modified_date',
      'available_date',
      'discontinued_date',
    ],
    (fdc, owner, brand, size, unit, household, modified, available, gone) => {
      const label = chosen.get(Number(fdc));
      if (label) {
        const texts = { owner, brand, size, unit, household, seen: available || modified };
        for (const [what, text] of Object.entries(texts)) label[what] = own(text);
        label.gone = gone !== '';
      }
    },
  );
  await readCsv(archive, 'food.csv', ['fdc_id', 'description'], (fdc, text) => {
    const label = chosen.get(Number(fdc));
    if (label) label.text = own(text);
  });
  return { labels: [...chosen.values()], brands };
}
