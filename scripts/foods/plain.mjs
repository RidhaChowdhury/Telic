/**
 * The plain foods that ship inside the app: USDA's survey foods, SR Legacy and Foundation Foods as one list, with one
 * entry for each food somebody would type. assets/foods/README.md says how the file is read.
 */
import { words } from '../../src/domain/food/words.ts';
import { EVERYDAY } from './everyday.mjs';
import { cutName, otherNames, plainName } from './names.mjs';
import { readCsv, readJson } from './sources.mjs';

const KJ_PER_KCAL = 4.184;
const MOST_SERVINGS = 5;
const MOST_AKA = 6;

/**
 * Which of two rows for the same food stays: the most exact one, and among those the survey's. It was made from the
 * newest of USDA's own numbers, it is for foods as they are eaten, and it has the best household servings. SR Legacy
 * adds what the survey does not count, such as raw cuts, flours and spices. Foundation Foods adds what is in neither.
 */
const WINS = { survey: 0, legacy: 1, foundation: 2 };

const number = (text) => (text === undefined || text === null || text === '' ? null : Number(text));
/** kcal as USDA states it. Turned from kJ only when that is all there is. Unknown stays null. */
const kcalOf = (kcal, kj) => kcal ?? (kj === null || kj === undefined ? null : kj / KJ_PER_KCAL);

/** USDA's numbers for the four things we show, by the ids of each source. The survey uses the old numbers. */
const NUTRIENTS = {
  survey: { 208: 'kcal', 268: 'kj', 203: 'protein', 205: 'carbs', 204: 'fat' },
  legacy: { 1008: 'kcal', 1062: 'kj', 1003: 'protein', 1005: 'carbs', 1004: 'fat' },
};

/** Rows of one source as { id, source, text, group, kcal, protein, carbs, fat, servings, usualGrams, also }. */
async function readFoods(archive, source) {
  const foods = new Map();
  await readCsv(archive, 'food.csv', ['fdc_id', 'description', 'food_category_id'], (id, text, group) =>
    foods.set(id, { id: Number(id), source, text, group, per100: {}, servings: [], usualGrams: null, also: [], madeOf: [] }),
  );
  const groups = new Map();
  if (source === 'survey')
    await readCsv(archive, 'wweia_food_category.csv', ['wweia_food_category', 'wweia_food_category_description'], (id, name) =>
      groups.set(id, name),
    );
  else await readCsv(archive, 'food_category.csv', ['id', 'description'], (id, name) => groups.set(id, name));
  await readCsv(archive, 'food_nutrient.csv', ['fdc_id', 'nutrient_id', 'amount'], (id, nutrient, amount) => {
    const what = NUTRIENTS[source][nutrient];
    const food = what && foods.get(id);
    if (food) food.per100[what] = number(amount);
  });
  const units = new Map();
  if (source === 'survey')
    // What the survey made a food of: the only word on whether "Frog legs" are fried.
    await readCsv(archive, 'input_food.csv', ['fdc_id', 'sr_description'], (id, what) => foods.get(id)?.madeOf.push(what));
  await readCsv(archive, 'measure_unit.csv', ['id', 'name'], (id, name) => units.set(id, name));
  await readCsv(
    archive,
    'food_portion.csv',
    ['fdc_id', 'seq_num', 'amount', 'measure_unit_id', 'portion_description', 'modifier', 'gram_weight'],
    (id, at, amount, unit, said, modifier, grams) => {
      const food = foods.get(id);
      if (!food || !(Number(grams) > 0)) return;
      if (said === 'Quantity not specified') food.usualGrams = Number(grams);
      // 9999 is "undetermined": then the words are in the modifier.
      else
        food.servings.push([
          said || [amount, unit === '9999' ? '' : units.get(unit), modifier].filter(Boolean).join(' '),
          Number(grams),
          Number(at),
        ]);
    },
  );
  if (source === 'survey')
    await readCsv(
      archive,
      'food_attribute.csv',
      ['fdc_id', 'food_attribute_type_id', 'value'],
      (id, type, value) => type === '1001' && foods.get(id)?.also.push(value),
    );
  for (const food of foods.values()) {
    food.group = groups.get(food.group) ?? '';
    food.servings.sort((a, b) => a[2] - b[2]);
  }
  return [...foods.values()];
}

/** Foundation Foods come as one JSON file. Newer ones have their energy only by Atwater's factors: the food's own before the general ones. */
async function readFoundation(archive) {
  const { FoundationFoods: foods } = await readJson(archive, '*.json');
  return foods.map((food) => {
    const amount = (id) => number(food.foodNutrients.find((n) => n.nutrient.id === id)?.amount);
    return {
      id: food.fdcId,
      source: 'foundation',
      text: food.description,
      group: food.foodCategory?.description ?? '',
      per100: {
        kcal: amount(1008) ?? amount(2048) ?? amount(2047),
        kj: amount(1062),
        protein: amount(1003),
        carbs: amount(1005) ?? amount(1050),
        fat: amount(1004) ?? amount(1085),
      },
      servings: (food.foodPortions ?? [])
        .filter((p) => p.measureUnit?.name !== 'RACC' && p.gramWeight > 0)
        .map((p) => [[p.amount ?? 1, p.measureUnit?.name, p.modifier].filter(Boolean).join(' '), p.gramWeight, p.sequenceNumber]),
      usualGrams: null,
      also: [],
      madeOf: [],
    };
  });
}

// ---------- which rows are foods somebody would type ----------
const NOT_HERE = {
  survey: {
    /** Food for babies has rules of its own, and restaurants and brands come from the server with their own numbers. */
    group:
      /baby|formula|human milk|not included in a food category|vegetables on a sandwich|nutrition bars|nutritional beverages|nutritional powders/i,
    text: [
      /as ingredient|reported separately|for use (on|with)|from other sources|not reconstituted|^topping from/i,
      /\bschool\b/i,
      /\((?!skim|\d|solids)[^)]*(Burger King|McDonald|Kellogg|General Mills|Quaker|KIND|Kashi|Nature Valley|Red Bull|Monster|Rockstar|NOS|SoBe|Mountain Dew|Full Throttle|No Fear|Vault|XS|Gatorade|Powerade|Ocean Spray|Hershey|Nabisco)[^)]*\)/i,
      // "With butter or oil" stands for each of them.
      /(made|cooked|fried|fat added,?) (with )?(oil|butter|margarine|animal fat|cooking spray)\b/i,
      /^Rice, (white|brown).*with .*fat added|^Pasta, whole grain, with .*(meat|poultry|seafood|vegetables)|^Pasta with .*(meat|poultry|seafood), .*vegetables.*heat/i,
      /armadillo|groundhog|opossum|raccoon|squirrel|beaver|\bbear\b|ostrich|cottonseed|^Fat back|^Table fat|^Oil or table|^Beverage, NFS|^Meat, NFS|^Raw vegetable/i,
      /made with (light|any type|mayonnaise-type|creamy|Italian|French|low|reduced)/i,
      /special formula|prepared from .* mix, sugar free/i,
      /wheat bun|, white bread$|reduced (calorie|fat).* sandwich|sandwich.*reduced fat/i,
    ],
  },
  legacy: {
    /** Dishes and brands of 2018. The survey has the dishes, and newer. */
    group: /^(Baby Foods|Fast Foods|Restaurant Foods|American Indian\/Alaska Native Foods|Meals, Entrees, and Side Dishes)$/,
    text: [
      // A word in capitals is a brand.
      /\b[A-Z][A-Z&'’.-]{2,}\b/,
      /^(Archway|Pillsbury|Kraft|Oscar Mayer|Udi's|Schar|Glutino|Van's|Goya|Silk|Vitasoy|House Foods|Ruffed|Martha White|Heinz|Rudi's|Andrea's|Louis Rich|Butterball|Reddi)/i,
      /with (added )?salt( added)?($|,)|salted, with|low sodium|reduced sodium|less sodium|industrial|imported|Australian|New Zealand|Wagyu|Aust\. |composite|separable fat|seam fat|giblets|with added solution|enhanced|mechanically|infant|formulated/i,
      /unprepared|ramen noodle, (beef|chicken)|tabletop|dry mix|dry, mix|, mix\b|condensed(?!, sweetened)|undiluted|frozen concentrate|protein-fortified|calcium fortified|hydrogenated|interesterified|skin only|glandless|defatted|dehydrated|syrup|stewed, with|liquid from|leafy tips|water pack/i,
      /with aspartame|with sodium saccharin|with sucralose|olestra|nonfat milk solids|imitation|cottonseed|sheanut|teaseed|ucuhuba|cupu|babassu|tomatoseed|menhaden|meat extender|rennin|with no sugar|sulfured, (stewed|uncooked, with)/i,
      /^(Chicken|Turkey|Duck), .*(roasting|stewing|capons?|retail parts|all classes|from whole|whole,|canned|batter|young hen|young tom|\bback\b|neck|diced|cornish)/i,
      /^(Chicken|Turkey), .*\b(cooked|fried|roasted|stewed|braised|canned|dark meat(?!, (thigh|drumstick), meat only, raw)|light meat)\b(?<!liver, cooked, simmered)|^(Turkey|Duck), .*(young|wild)/i,
      /^Game meat ?, (?!(bison|deer|elk|rabbit|goat)\b)|^(Emu|Ostrich|Guinea hen|Dove|Quail, breast|Pheasant, (breast|leg))|human|herbal extract|supplement|replacement|Dutch brand|luxury loaf|picnic loaf|honey roll|headcheese/i,
      /\bprime\b|^Fish, tuna, light, canned in water, without salt/,
      /exposed to ultraviolet|water pack|juice pack|, heated|home-prepared from recipe|margarine|fukoku|sprouted, cooked|(fruit|pies?|berries|cherries).*frozen|california|florida|arizona|par ?fried|cottage-cut|extruded|granules|unheated|freeze-dried|jellied|stabilized|pasteurized(?!, process)|^Egg, (white|yolk|whole), dried|high-?fat|added peanuts|lauric|anhydrous|self-rising|degermed|protein fortified|milkfat, with|farmed|\bqueen\b|variety pack/i,
      /^Beef, .*(cured, (breakfast|luncheon)|grass-fed, strip)|patties|^Pork, .*(backfat|breakfast strips|rendered|ears|jowl|links)|mince/i,
      /^(Peppers, hot|Spinach|Squash|Potato(es)?|Corn|Peas|Broccoli|Carrots|Cauliflower|Brussels|Kale|Collards|Okra|Onions|Beans, snap).*(frozen|canned|microwaved|sauteed)/i,
      /ground.*(crumbles|loaf|pan-broiled)|patties, frozen/i,
      /^Pork, .*(cured, (ham|shoulder)|rump|shank half|picnic|whole)|(top|center) loin \(roasts|country-style/i,
    ],
  },
  foundation: {
    group: /^$/,
    text: [
      /^(Restaurant|Eggs?), |pre-gelatinized|organic|unprepared|mature, raw|with additives|coarse|^Beef|^Pork|^Chicken|sodium added|puffed$|(raw|ripe) and|overripe|^Baked beans|, frozen|rind only|^Oat milk|^Soy milk|frijoles|singles|, restaurant$/i,
    ],
  },
};
/** Of these groups of SR Legacy only this is not in the survey already, by a better name. */
const ONLY = {
  'Baked Products': /crumbs|phyllo|pie crust|puff pastry|wonton|leavening|croutons|matzo|melba|ladyfinger|hush pupp/i,
  Snacks: /jerky|rice cakes|pork skins|banana chips|sesame sticks|tropical|taro chips|sweet potato chips/i,
  Sweets:
    /baking chocolate|cocoa|sugars?,|syrups?, (maple|corn|malt|sorghum)|honey|molasses|jams|marmalade|dark, \d|semisweet|sweeteners?|agave|frostings|fruit butters|gelatins?, dry/i,
  Beverages: /protein powder|distilled|instant, regular, powder|decaffeinated, powder|coconut water|cocoa/i,
  'Soups, Sauces, and Gravies': /^(Sauce|Gravy)|broth|stock|bouillon|ramen/i,
  'Fats and Oils': /^(Oil|Lard|Fat|Butter)/,
  'Breakfast Cereals': /oats, regular|grits.*dry|farina.*dry|puffed|granola|wheat germ/i,
};
const NOT_SOLD = /separable lean|variety meats/;
const isHere = ({ source, group, text }) =>
  !NOT_HERE[source].group.test(group) &&
  !NOT_HERE[source].text.some((not) => not.test(text)) &&
  (source !== 'legacy' ||
    ((ONLY[group]?.test(text) ?? true) && (!NOT_SOLD.test(text) || cutName(text) !== null || text.startsWith('Game'))));

// ---------- servings ----------
const NO_SERVING =
  /\brecipe\b|^1 (whole pie|pie (crust|shell)|crust)\b|cubic inch|linear inch|surface inch|guideline amount|^1 (fl oz|oz)\b|yields|oz, raw|\blb\b|pound|package|container|NLEA|quart|gallon|bunch|\bhead\b|\bloaf|cake \(|whole cake|racc|crate|case|100 calorie|school|^1 bird|\bbushel|refuse/i;
/** "1 medium or regular slice" is a slice. */
const servingLabel = (said) =>
  said
    .replace(/\s*\([^)]*\)?/g, '')
    .replace(/^1 serving (?=\d)/, '')
    .replace(/\bsmall or medium single serving bag\b/, 'medium bag')
    .replace(/ single serving bag\b/, ' bag')
    .replace(/^1-3 ring /, '1 ')
    .replace(/\b(medium or regular|regular|medium) (slice|piece)\b/, '$2')
    .replace(/, any size\b/, '')
    .replace(/\b(large or thick|large\/thick)\b/, 'large')
    .replace(/\b(small or thin\/very thin|small or thin)\b/, 'thin')
    .replace(/\bsmall\/regular\b/, 'medium')
    .replace(/\btablespoons?\b/, 'tbsp')
    .replace(/\bteaspoons?\b/, 'tsp')
    .replace(
      /,? (NFS|NS as to (?:size|form|shape)|cooked|raw|solids|ready-to-eat|boneless( and skinless)?|bone removed|bone and skin removed|unpopped|without refuse|with refuse|pitted|fluid|not packed|about.*|approx.*|approximately.*|serving size)(?=,|$)/g,
      '',
    )
    .replace(/^(\d+) (cup|serving|piece|slice|tbsp|tsp|oz)s\b/, '$1 $2')
    .replace(/^1\.0\b/, '1')
    .replace(/^0\.5\b/, '1/2')
    .replace(/^0\.25\b/, '1/4')
    .replace(/^\.5\b/, '1/2')
    .replace(/\s+/g, ' ')
    .replace(/[ ,]+$/, '')
    .trim();

function servingsOf(food) {
  const seen = new Set();
  const list = [];
  // Drinks are measured by the fluid ounce, and drunk by the cup. What is poured by the shot is not.
  const ounce = food.servings.find(([said]) => /^1 fl oz( \((no ice|NFS)\))?$/.test(said));
  const cup =
    ounce && !food.servings.some(([said]) => /^1 cup$|\bshot\b|jigger|\b1\.5 fl oz/i.test(said)) ? [['1 cup', ounce[1] * 8]] : [];
  for (const [said, grams] of [...cup, ...food.servings]) {
    const label = servingLabel(said);
    if (
      NO_SERVING.test(said) ||
      !/^[1-9]/.test(label) ||
      label.includes('=') ||
      !/[a-z]{2}/i.test(label) ||
      label.length > 40 ||
      grams > 1000 ||
      grams < 0.05 ||
      seen.has(label)
    )
      continue;
    seen.add(label);
    list.push([label, Math.round(grams * 10) / 10]);
  }
  return list;
}

/** How many of a serving are usually eaten at once, when that is a number somebody would say. */
const TIMES = [1, 2, 3, 0.5, 1.5, 4, 5, 6, 8, 10, 12];
function usualOf(servings, grams) {
  if (!servings.length) return { servings, usual: 1 };
  if (!grams) {
    // SR Legacy's "3 oz" is one ounce, three times: then the number can be changed without a sum.
    const [, times, unit] = /^([2-9]) (oz|tbsp|tsp)$/.exec(servings[0][0]) ?? [];
    const first = times ? [`1 ${unit}`, Math.round((servings[0][1] / times) * 10) / 10] : servings[0];
    return { servings: [first, ...servings.slice(1)].slice(0, MOST_SERVINGS), usual: Number(times ?? 1) };
  }
  const off = ([, one], i) => {
    const [times, away] = TIMES.map((n) => [n, Math.abs(Math.log((n * one) / grams))]).reduce((best, next) =>
      next[1] < best[1] - 0.02 ? next : best,
    );
    // A round number of a serving that is named early beats an odd number of one that fits a little better.
    return { i, times, cost: away + TIMES.indexOf(times) * 0.04 + i * 0.01 };
  };
  const best = servings.map(off).reduce((a, b) => (b.cost < a.cost ? b : a));
  const first = servings[best.i];
  return { servings: [first, ...servings.filter((s) => s !== first)].slice(0, MOST_SERVINGS), usual: best.times };
}

/** The serving everyday.mjs asks for: one of USDA's by the words it begins with, or its own with its grams. */
function chosen({ serving, usual, text }, servings) {
  const [unit, grams] = serving.split('=');
  const fits = servings.filter(([label]) => label.startsWith('1 ') && label.includes(unit));
  const first = grams
    ? [`1 ${unit}`, Number(grams)]
    : (fits.find(([label]) => !/mini|cocktail|small|thin|snack|crust not/.test(label)) ?? fits[0]);
  if (!first) throw new Error(`USDA has no "${unit}" of ${text}, only ${servings.map(([label]) => label).join(', ')}`);
  const others = servings.filter(([label, one]) => label !== first[0] && one !== first[1]);
  return { servings: [first, ...others].slice(0, MOST_SERVINGS), usual: usual ?? 1 };
}

/** Nobody eats this much at once: a whole sausage ring, a whole crust. */
const MOST_AT_ONCE = 1000;

/** The same servings, with one in front that a person would eat at once. */
export function edible({ servings, usual }, kcal) {
  const fits = ([, grams], times = 1) => (grams * times * kcal) / 100 <= MOST_AT_ONCE;
  if (!servings.length || fits(servings[0], usual)) return { servings, usual };
  const first = servings.find((serving) => fits(serving)) ?? ['100 g', 100];
  return { servings: [first, ...servings.filter((s) => s !== first && s[0] !== first[0])].slice(0, MOST_SERVINGS), usual: 1 };
}

// ---------- what a bare name may stand on ----------
/** A name with one of these says how the food is. Without one it is bare. */
export const SAYS_HOW =
  /\b(raw|uncooked|cooked|baked|broiled|roasted|boiled|steamed|grilled|fried|braised|stewed|simmered|poached|sauteed|microwaved|breaded|coated|sweetened|with butter or oil|dry|dried|canned|smoked|toasted|frozen|rotisserie|restaurant|fast food|homemade)\b/i;
export const SAYS_WHERE = /\b(restaurant|fast food)\b/i;
/** Parts of USDA's names that say how a food was made, or nothing. Without them the rows of one food have one name. */
const MADE =
  /^(NFS|NS as to .*|raw|cooked|boiled|baked|broiled|roasted|steamed|grilled|fried|braised|stewed|simmered|poached|sauteed|microwaved|pan-[\w-]+|or (roasted|broiled|fried)|(baked|boiled|steamed|fried) or (broiled|baked|fried|steamed|boiled)|(dry|moist) heat|coated|breaded|no added fat|fat added|with(out)? salt( added)?|from (raw|fresh|frozen|canned|dried|pre-cooked)|frozen|canned|fresh|rotisserie|Atlantic and Pacific|mixed species)$/i;
/** The same, for where it was made. */
const PLACE_MADE =
  /^(NFS|NS as to .*|no added fat|fat added|(from )?(restaurant|fast food)( (or|\/) (restaurant|fast food))?|(from )?home recipe|prepared from recipe|homemade|(from )?frozen|ready-to-heat|from (school lunch|other sources)|school)$/i;
const PLAIN = /\b(raw|cooked|boiled|baked|broiled|roasted|steamed|grilled|poached|dry heat|no added fat)\b/i;
/** Baked potato chips are another product than potato chips, and not their plain kind. */
const NOT_PLAIN =
  /coated|breaded|batter|fried|(?<!no added )\bfat added|restaurant|fast food|school|with (a )?sauce|grilled with sauce|smoked|made with|frozen meal|chips, baked/i;
// In the order the words stand: "Rice, cooked, with milk" is not rice milk.
const sameFoodBy = (text, drop) =>
  words(
    text
      .split(/, ?/)
      .filter((part) => !drop.test(part))
      .join(' '),
  ).join(' ');
const near = (kcal, other) => Math.abs(kcal - other) <= Math.max(3, 0.07 * other);

/**
 * Gives each food what a bare name of it is measured against: `plain`, the rows of the same food that are raw or plainly
 * cooked, and `home`, the rows of it that are not from a restaurant. Each as { kcal, id, source, text }.
 */
function compared(foods, rows) {
  const listed = rows.filter((row) => row.kcal !== null);
  const made = Map.groupBy(listed, ({ text }) => sameFoodBy(text, MADE));
  const placed = Map.groupBy(listed, ({ text }) => sameFoodBy(text, PLACE_MADE));
  for (const food of foods) {
    food.plain = (made.get(sameFoodBy(food.text, MADE)) ?? []).filter(({ text }) => PLAIN.test(text) && !NOT_PLAIN.test(text));
    food.home = SAYS_WHERE.test(food.text)
      ? (placed.get(sameFoodBy(food.text, PLACE_MADE)) ?? []).filter(({ text }) => !/restaurant|fast food|school/i.test(text))
      : [];
  }
}

/** Why a food may not have the name it has, or null. `plain` and `home` are kcal in 100 g of the rows to compare with. */
export function wrongName({ name, kcal, plain, home }) {
  if (!SAYS_HOW.test(name) && plain.length && !plain.some((other) => near(kcal, other)))
    return `${name} has ${kcal} kcal, and plainly cooked or raw it has ${plain.join(' or ')}`;
  if (!SAYS_WHERE.test(name) && !home.every((other) => near(kcal, other)))
    return `${name} is from a restaurant with ${kcal} kcal, and elsewhere it has ${home.join(' or ')}`;
  return null;
}
const against = (food) => ({
  name: food.name,
  kcal: round(food.kcal, 0),
  plain: food.plain.map((row) => round(row.kcal, 0)),
  home: food.home.map((row) => round(row.kcal, 0)),
});

/** The word for what was done to a food whose bare name was another one, from what the survey made it of. */
function whatItIs({ madeOf = [] }) {
  const has = (what) => madeOf.some((one) => what.test(one));
  if (has(/breading|batter/i)) return 'breaded';
  if (has(/^sugars?,/i)) return 'sweetened';
  if (has(/\b(oil|butter|margarine|table fat)\b/i)) return 'with butter or oil';
  return 'cooked';
}
/** Which plainly cooked row gets the bare name. */
const PLAINEST = [
  /\b(baked|broiled|roasted)\b/i,
  /\bboiled\b/i,
  /\b(steamed|poached)\b/i,
  /\b(cooked|dry heat|no added fat)\b/i,
  /\bgrilled\b/i,
];
const plainness = ({ text }) => {
  const at = PLAINEST.findIndex((how) => how.test(text));
  return at === -1 ? PLAINEST.length : at;
};

/**
 * A bare name stands only on a row that has about the calories of the food raw or plainly cooked. USDA's row for a fish
 * "not further specified" is the fried one. Such a row loses the name: a mix of others is left out, any other one says
 * what it is, and the name goes to the plainly cooked row.
 */
function withBareNames(foods) {
  const byId = new Map(foods.map((food) => [food.id, food]));
  const out = new Set();
  for (const food of foods) {
    if (food.everyday || SAYS_HOW.test(food.name) || !wrongName({ ...against(food), home: [] })) continue;
    const bare = food.name;
    if (/\bNFS\b|NS as to/.test(food.text)) out.add(food);
    else food.name = `${bare}, ${whatItIs(food)}`;
    food.key = keyOf(food.name);
    const cooked = food.plain.filter(({ id, text }) => byId.has(id) && !/\braw\b/i.test(text)).map(({ id }) => byId.get(id));
    if (cooked.some((other) => other.everyday)) continue;
    const [next] = cooked.sort((a, b) => plainness(a) - plainness(b) || isBetter(a, b));
    if (!next) continue;
    next.before = next.name;
    next.name = bare;
    // It is now the food that is typed, so it is as usual as the row that had the name.
    next.usualAs = food.source;
    next.key = keyOf(bare);
  }
  return foods.filter((food) => !out.has(food));
}

// ---------- one entry for each food ----------
const JOINS = new Set(['and', 'or', 'of', 'the', 'a', 'in', 'with']);
const keyOf = (name) =>
  [...new Set(words(name))]
    .filter((word) => !JOINS.has(word))
    .sort()
    .join(' ');
/** Said of a food whose calories are the same without it. The food then stands for both. */
const NO_MATTER =
  /, (homemade|restaurant|fast food|reduced sodium|low sodium|lower sodium|lightly salted|unsalted|salted|decaffeinated|caffeine free|with calcium added|with high vitamin C|lactose free|vitamin and mineral fortified|frozen|canned|from frozen|packaged|toasted|NS as to form)\b|\b(lactose free|decaffeinated), /g;

const vagueness = (text) =>
  (text.match(/\bNS as to\b/g) ?? []).length * 2 +
  (/\bNFS\b/.test(text) ? 1 : 0) -
  (/no added fat|without salt/.test(text) ? 1 : 0);
/**
 * SR Legacy has a cut up to ten times, with other fat left on and from other cattle. What a shop sells is trimmed, and
 * "all grades" is the middle of them. Prime and an eighth of an inch of fat double the calories of a tenderloin.
 */
const cutFrom = (text) =>
  (/trimmed to (?!0")/.test(text) ? 10 : 0) +
  ['all grades', 'choice', 'select', 'prime'].findIndex((grade) => text.includes(grade));
const isBetter = (a, b) =>
  (b.everyday ? 1 : 0) - (a.everyday ? 1 : 0) ||
  (a.vague > 1 ? 1 : 0) - (b.vague > 1 ? 1 : 0) ||
  WINS[a.source] - WINS[b.source] ||
  a.vague - b.vague ||
  cutFrom(a.text) - cutFrom(b.text) ||
  a.text.length - b.text.length ||
  a.id - b.id;

const MEAT = /^(Poultry|Beef|Pork|Lamb|Finfish)/;
/** Two names whose calories say that it makes no difference which one is logged. */
const isSame = (food, other) => !!other && other !== food && Math.abs(other.kcal - food.kcal) <= Math.max(3, 0.07 * other.kcal);

const round = (value, places) => (value === null || value === undefined ? null : Math.round(value * 10 ** places) / 10 ** places);

/** Other words for a food that its name does not have. */
function otherWords(name, said) {
  const has = new Set(words(name));
  const list = [];
  for (const part of said.flatMap((text) => text.split(/[;|]/))) {
    const other = part.replace(/\s+/g, ' ').trim();
    if (
      !other ||
      other.length > 60 ||
      /\bNS as\b|\bNFS\b|"|\bNS\b|includes|recipe|\ball\b|\bany\b|added|type|with or with|container|commercially/i.test(other)
    )
      continue;
    const fresh = words(other).filter((word) => !has.has(word) && !JOINS.has(word));
    if (!fresh.length) continue;
    fresh.forEach((word) => has.add(word));
    list.push(other.replace(/,/g, ' ').replace(/\s+/g, ' '));
  }
  return list.slice(0, MOST_AKA);
}

/** How usual a food is that nobody put in everyday.mjs. A food without a further word is asked for more. */
function rough({ source, usualAs = source, name }) {
  const parts = name.split(',').length;
  return round(Math.max(0.05, (usualAs === 'survey' ? 0.32 : 0.2) - 0.04 * (parts - 1) - (name.length > 45 ? 0.1 : 0)), 2);
}

/**
 * SR Legacy tells rows apart that nobody would: how a cut was trimmed, what a can was packed in. A name that needs that
 * many words is not one that is typed.
 */
const isTooFine = ({ source }, name) =>
  name.length > (source === 'survey' ? 80 : 44) || (source !== 'survey' && name.split(', ').length > 3);

const PLACE = /, (homemade|restaurant|fast food)\b/;
/** The foods that do not need the words where they were made: no other row of the food has other calories. */
function withoutPlace(foods) {
  const groups = Map.groupBy(foods, ({ name }) => keyOf(name.replace(PLACE, '')));
  return [...groups.values()].flatMap((group) => {
    const [first] = group;
    return group.every((food) => food === first || isSame(food, first))
      ? group.filter(
          (food) =>
            !food.everyday && PLACE.test(food.name) && !wrongName({ ...against(food), name: food.name.replace(PLACE, '') }),
        )
      : [];
  });
}

/** "NS as to fat" is a mix of with and without, "fried or baked" of both. The two are in the list by their own names. */
const NOT_SAID = /NS as to (fat( type)?|fried or baked)$/;
const isMix = (text, texts) =>
  NOT_SAID.test(text) && ['no added fat', 'fried'].some((one) => texts.has(text.replace(NOT_SAID, one)));

/** The list from rows of the three sources. Pure, so it can be tested on a handful of them. */
export function plainList(rows, everyday = EVERYDAY) {
  const known = new Map(everyday.map((one) => [`${one.source}: ${one.text}`, one]));
  const used = new Set();
  let foods = [];
  const listed = [];
  const texts = new Set(rows.map(({ text }) => text));
  for (const row of rows) {
    const mine = known.get(`${row.source}: ${row.text}`);
    if (mine) used.add(mine);
    const kcal = kcalOf(row.per100.kcal ?? null, row.per100.kj);
    if (kcal === null || (!mine && !isHere(row))) continue;
    listed.push({ ...row, kcal });
    if (!mine && isMix(row.text, texts)) continue;
    const name = mine?.name ?? plainName(row.text);
    if (!name || (!mine && isTooFine(row, name))) continue;
    foods.push({ ...row, kcal, name, everyday: mine, vague: vagueness(row.text), key: keyOf(name) });
  }
  const lost = everyday.filter((one) => !used.has(one));
  if (lost.length)
    throw new Error(`USDA has no such food any more: ${lost.map((one) => `${one.source}: ${one.text}`).join('; ')}`);

  compared(foods, listed);
  for (const food of withoutPlace(foods)) {
    food.name = food.name.replace(PLACE, '');
    food.key = keyOf(food.name);
  }
  foods = withBareNames(foods);
  const best = new Map();
  for (const food of foods) {
    const other = best.get(food.key);
    // Milk chocolate and chocolate milk have the same words. Two foods chosen by hand are two foods.
    if (food.everyday && other?.everyday && food.name !== other.name) best.set(food.name, food);
    else if (!other || isBetter(food, other) < 0) best.set(food.key, food);
  }
  const kept = [...best.values()].filter((food) => {
    if (food.everyday) return true;
    // Meat loses water when it is cooked. The same calories in 100 g are then not the same piece of meat.
    if (food.source !== 'survey' && MEAT.test(food.group) && /, raw\b/.test(food.name)) return true;
    const base = food.name.replace(NO_MATTER, '');
    if (base !== food.name && isSame(food, best.get(keyOf(base)))) return false;
    const faster = food.name.replace(', restaurant', ', fast food');
    if (faster !== food.name && isSame(food, best.get(keyOf(faster)))) return false;
    // The two older ways of naming go on for longer. Without its last words it can be a food that is here already.
    const parts = food.name.split(', ');
    return food.source === 'survey' || !parts.some((_, i) => i > 0 && isSame(food, best.get(keyOf(parts.slice(0, i).join(' ')))));
  });
  const wrong = kept.flatMap((food) => wrongName(against(food)) ?? []);
  if (wrong.length) throw new Error(`A name says less than it has to: ${wrong.join('; ')}`);
  return kept
    .map((food) => {
      const { everyday: mine, per100 } = food;
      const measured = edible(
        mine?.serving ? chosen(mine, servingsOf(food)) : usualOf(servingsOf(food), food.usualGrams),
        food.kcal,
      );
      return {
        ...against(food),
        id: food.id,
        protein: round(per100.protein, 1),
        carbs: round(per100.carbs, 1),
        fat: round(per100.fat, 1),
        servings: measured.servings,
        usual: measured.usual,
        popularity: mine?.popularity ?? rough(food),
        aka: mine?.aka?.length
          ? mine.aka
          : otherWords(food.name, [
              // The words it had before it got the bare name still find it.
              ...(food.before ? [food.before] : []),
              ...otherNames(food.text),
              ...food.also,
              ...(/\bmature seeds, raw|^Lentils, raw/.test(food.text) ? ['raw', 'uncooked', 'dried'] : []),
            ]),
        from: `${food.source}: ${food.text}`,
      };
    })
    .sort((a, b) => b.popularity - a.popularity || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id - b.id));
}

export async function readPlain({ survey, legacy, foundation }) {
  return [...(await readFoods(survey, 'survey')), ...(await readFoods(legacy, 'legacy')), ...(await readFoundation(foundation))];
}

/** The columns of a row in assets/foods/plain.json, in this order. */
const COLUMNS = ['id', 'name', 'kcal', 'protein', 'carbs', 'fat', 'servings', 'usual', 'popularity', 'aka'];

/**
 * What each bare or restaurant food of the list was compared with: [id, plain kcal, home kcal]. The test walks the
 * list with it, since it has none of USDA's rows.
 */
export function comparedFile(foods) {
  const rows = foods
    .filter(({ name, plain, home }) => (!SAYS_HOW.test(name) && plain.length) || (!SAYS_WHERE.test(name) && home.length))
    .sort((a, b) => a.id - b.id)
    .map(({ id, plain, home }) => JSON.stringify([id, [...new Set(plain)], [...new Set(home)]]).replaceAll(',', ', '));
  return `[\n  ${rows.join(',\n  ')}\n]\n`;
}

/** The list as the app reads it: one line for each food, so that a new release shows as changed lines. */
export function plainFile(foods, release) {
  const rows = foods.map((food) =>
    JSON.stringify(COLUMNS.map((column) => (column === 'aka' ? food.aka.join(', ') : food[column]))),
  );
  return `{\n"source": "U.S. Department of Agriculture, FoodData Central",\n"release": ${JSON.stringify(release)},\n"columns": ${JSON.stringify(COLUMNS)},\n"foods": [\n${rows.join(',\n')}\n]\n}\n`;
}
