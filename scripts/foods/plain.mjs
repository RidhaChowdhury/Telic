/**
 * The plain foods that ship inside the app: USDA's survey foods, SR Legacy and Foundation Foods as one list, with one
 * entry for each food somebody would type. assets/foods/README.md says how the file is read.
 */
import { G_PER_OZ } from '../../src/domain/food/amount.ts';
import { words } from '../../src/domain/food/words.ts';
import { BY_HAND } from './by-hand.mjs';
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
      // USDA has ounces that weigh a third more than an ounce does.
      (/^\d+ oz\b/.test(label) && Math.abs(grams / Number.parseInt(label, 10) - G_PER_OZ) > 4) ||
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

/** Nobody eats a cup of walnuts or a whole bar of baking chocolate as one helping. */
const HELPING = 400;

/**
 * The same servings, with a handful or a few spoons in front of a cup or a bar of something dense: an ounce of what is
 * a quarter fat or more (nuts, seeds, cheese, chocolate), a quarter cup of what is half starch or sugar (dry grains
 * and beans, flour, syrups).
 */
export function handful({ servings, usual }, { kcal, carbs, fat }) {
  const [first] = servings;
  if (!first || kcal < 300 || !/^1 (cup|bar)\b/.test(first[0]) || (first[1] * usual * kcal) / 100 <= HELPING)
    return { servings, usual };
  if (fat >= 25) {
    const ounce = ['1 oz', Math.round(G_PER_OZ * 10) / 10];
    return { servings: [ounce, ...servings.filter(([label]) => label !== ounce[0])].slice(0, MOST_SERVINGS), usual: 1 };
  }
  return carbs >= 50 && first[0].startsWith('1 cup') ? { servings, usual: 0.25 } : { servings, usual };
}

// ---------- what was added ----------
/**
 * What the survey made a food of says what its name keeps quiet: "Fish, haddock, baked or broiled" is made with "Oil or
 * table fat". Butter oil is not counted: with it the survey sets how much fat a dairy food has.
 */
const ADDED = {
  fat: /^(oil\b|oil or table fat|table fat|vegetable oil|olive oil|industrial oil|animal fat|fat,|butter,|margarine|shortening|lard)/i,
  sugar: /^(sugars?,|syrups?\b|honey\b)/i,
  coating: /breading|batter|^bread, crumbs/i,
};
const SEASONING = /^(salt|water|beverages, water|leavening|spices)\b|seasoning/i;
/** Flour on meat or fish is what it was fried in. In anything else it is what the food is made of. */
const IS_MEAT = /fish|seafood|shellfish|poultry|chicken|turkey|beef|pork|lamb|liver|meat/i;
/** The survey's groups of dishes: their fat and sugar are part of them, even when one other ingredient is left. */
const MADE_DISH = /doughnut|pastr|cakes|pies|cookies|bread|rolls|sandwich|pizza|dips|sauces|dressing|burrito|quesadilla/i;
/** Words of a name that already say what was added. */
const SAYS = {
  fat: /fried|fries|sauteed|with (added )?(butter|oil|margarine|fat)|butter|in (oil|fat)|creamed|\btots\b|\bchips\b|\bpuffs\b|drippings|breaded|coated/i,
  sugar: /\bsweetened|in syrup|honey|sugar|glazed|candied|frosted|kettle|nectar/i,
  coating: /breaded|coated|batter|nuggets|tenders|tempura/i,
};
const isAdded = (one) => Object.values(ADDED).some((what) => what.test(one));

/**
 * Whether the row is one food with something added, and not a dish that has fat or sugar because it is that dish: its
 * name is what its other ingredients are, or the survey has the same food with "no added fat".
 */
function isOneFood(row, plainSibling) {
  // What a baker or a sauce maker puts in belongs to what they make.
  if (MADE_DISH.test(row.group)) return false;
  if (plainSibling) return true;
  const mains = row.madeOf.filter((one) => !isAdded(one) && !SEASONING.test(one) && !/^flour\b/i.test(one));
  const name = words(plainName(row.text).split(',')[0]);
  const isIt = (main) =>
    name.every((word) => words(main).some((other) => other.includes(word) || (other.length > 3 && word.startsWith(other))));
  return mains.length > 0 && mains.every(isIt);
}

/**
 * What was added to one food, as a set of fat, sugar and coating. A row made of other rows of the survey, such as
 * "Fish, haddock, NFS" from the fried one, has what they have. `byText` are the survey's rows by their own words.
 */
function additions(row, byText, hasPlain, known = new Map()) {
  const before = known.get(row);
  if (before) return before;
  const found = new Set();
  known.set(row, found);
  const of = (row.madeOf ?? []).filter((one) => !SEASONING.test(one));
  const kind = (text) => text.split(',')[0];
  if (of.length && of.every((one) => byText.has(one) && byText.get(one) !== row && kind(one).startsWith(kind(row.text)))) {
    for (const one of of) for (const what of additions(byText.get(one), byText, hasPlain, known)) found.add(what);
    return found;
  }
  const added = new Set();
  for (const one of row.madeOf ?? []) {
    for (const [what, is] of Object.entries(ADDED)) if (is.test(one)) added.add(what);
    if (/^flour\b/i.test(one) && IS_MEAT.test(`${row.group} ${row.text}`)) added.add('coating');
  }
  if (added.size && isOneFood(row, hasPlain(row))) for (const what of added) found.add(what);
  return found;
}

/** The name, with the words for what was added that it does not have yet. */
function saying(name, added, row) {
  const missing = ['coating', 'fat', 'sugar'].filter((what) => added.has(what) && !SAYS[what].test(name));
  if (!missing.length) return name;
  const fried = row.madeOf.some((one) => /^vegetable oil/i.test(one));
  const said = missing.includes('coating')
    ? added.has('fat') && !/fried/i.test(name)
      ? fried
        ? 'breaded and fried'
        : 'breaded with fat'
      : 'breaded'
    : missing.map((what) => (what === 'fat' ? 'with fat' : 'sweetened')).join(', ');
  const [, before, where = ''] = /^(.*?)(, (?:restaurant|fast food))?$/.exec(name);
  const joined = /^with /.test(said) && /\b(baked|boiled|broiled|cooked|grilled|roasted|steamed)$/.test(before) ? ' ' : ', ';
  return `${before}${joined}${said}${where}`;
}

// ---------- what a bare name may stand on ----------
/** A name with one of these says how the food is. Without one it is bare. */
export const SAYS_HOW =
  /\b(raw|uncooked|cooked|baked|broiled|roasted|boiled|steamed|grilled|fried|braised|stewed|simmered|poached|sauteed|microwaved|breaded|coated|sweetened|with butter or oil|with fat|dry|dried|canned|smoked|toasted|frozen|rotisserie|restaurant|fast food|homemade)\b/i;
export const SAYS_WHERE = /\b(restaurant|fast food)\b/i;
/** Parts of USDA's names that say how a food was made, where it is from, or nothing. Without them one food has one name. */
const MADE =
  /^(NFS|NS as to .*|raw|cooked|boiled|baked|broiled|roasted|steamed|grilled|fried|braised|stewed|simmered|poached|sauteed|microwaved|pan-[\w-]+|or (roasted|broiled|fried)|(baked|boiled|steamed|fried) or (broiled|baked|fried|steamed|boiled)|(dry|moist) heat|coated|breaded|no added fat|fat added|made with .*|with(out)? salt( added)?|from (raw|fresh|frozen|canned|dried|pre-cooked)|frozen|canned|fresh|rotisserie|home-prepared|home recipe|homemade|Atlantic|Pacific|Atlantic and Pacific|mixed species|wild|farmed|channel|rainbow|all (types|varieties|commercial varieties|areas|grades|classes)|commercial varieties|year round average)$/i;
/** The same, for where it was made. */
const PLACE_MADE =
  /^(NFS|NS as to .*|no added fat|fat added|(from )?(restaurant|fast food)( (or|\/) (restaurant|fast food))?|(from )?home recipe|prepared from recipe|homemade|(from )?frozen|ready-to-heat|from (school lunch|other sources)|school)$/i;
/** A row with one of these, or made with something added, is no measure of the plain food. A mix or a guess is none either. */
const NOT_PLAIN =
  /coated|breaded|batter|fried|(?<!no added )\bfat added|with (butter|oil|margarine|fat)|made with|\bsweetened|in syrup|syrup pack|in oil|candied|glazed|honey|\bNFS\b|NS as to (fat|type of fat)|restaurant|fast food|school|with (a )?sauce|grilled with sauce|smoked|pickled|condensed|frozen meal|chips, baked/i;
/** Said of the same food made with something that a plain one is not. Only then is there a plain kind of it to be. */
const OTHERWISE = /fried|breaded|coated|(?<!no added )\bfat added|with (butter|oil)|made with (oil|butter|margarine)/i;
/** As it comes, and not yet cooked. */
const UNCOOKED = /\braw\b|uncooked|\bdry\b(?! heat)|\bdried\b/i;
const WAYS = [
  /\b(baked|broiled|roasted|grilled|dry heat)\b/i,
  /\b(boiled|steamed|poached|simmered|stewed|braised|moist heat)\b/i,
];
const wayOf = (text) => WAYS.findIndex((way) => way.test(text));
// In the order the words stand: "Rice, cooked, with milk" is not rice milk.
const sameFoodBy = (text, drop) =>
  words(
    text
      .replace(/flatfish \([^)]*\)/i, 'flounder')
      .split(/, ?/)
      .filter((part) => !drop.test(part.trim()))
      .join(' '),
  ).join(' ');
const near = (kcal, other) => Math.abs(kcal - other) <= Math.max(3, 0.07 * other);
const middle = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};

/**
 * The rows a bare name of this one is measured against, never itself: plain rows of the same food that are cooked the
 * same way, else plain ones cooked in any way. A raw or dry row is measured against raw or dry ones only.
 */
function reference(food, family) {
  const others = family.filter((row) => row.id !== food.id && !row.added.size && !NOT_PLAIN.test(row.text));
  const uncooked = UNCOOKED.test(food.text);
  const alike = others.filter((row) => UNCOOKED.test(row.text) === uncooked);
  const way = wayOf(food.text);
  const same = way === -1 ? [] : alike.filter((row) => wayOf(row.text) === way);
  return same.length ? same : alike;
}

/** Raw, "dry heat" or "no added fat" in USDA's own words, with nothing added: the plain food, whatever else there is. */
const isStatedPlain = (row) =>
  !row.added.size && /\braw\b|no added fat|cooked, dry heat/i.test(row.text) && !/NS as to|\bNFS\b/.test(row.text);

/**
 * Gives each food what a bare name of it is measured against: `plain`, see `reference`, `open`, whether USDA also has it
 * made another way, and `home`, the rows of it that are not from a restaurant. A row that is stated to be plain needs
 * neither.
 */
function compared(foods, made, rows) {
  const placed = Map.groupBy(rows, ({ text }) => sameFoodBy(text, PLACE_MADE));
  for (const food of foods) {
    const family = made.get(sameFoodBy(food.text, MADE)) ?? [];
    const stated = isStatedPlain(food);
    // Measured: what is in everyday.mjs, and what USDA also has made another way. Only the second asks for a decision when
    // it has no plain row: USDA's pancakes have oil and sugar in them because they are pancakes.
    const varies =
      saying(food.name, food.added, food) !== food.name ||
      family.some((row) => row.id !== food.id && (row.added.size || OTHERWISE.test(row.text)));
    food.open = !stated && varies;
    food.plain = stated || !(varies || food.everyday) ? [] : reference(food, family);
    food.home = SAYS_WHERE.test(food.text)
      ? (placed.get(sameFoodBy(food.text, PLACE_MADE)) ?? []).filter(({ text }) => !/restaurant|fast food|school/i.test(text))
      : [];
  }
}

/**
 * Why a food may not have the name it has, or null. `plain` and `home` are kcal in 100 g of the rows to compare with:
 * a bare name is measured against the middle of the plain ones. `alone` says that the food has other rows and none of
 * them can measure it, so that somebody has to decide.
 */
export function wrongName({ name, kcal, plain, home, alone = false }) {
  if (!SAYS_HOW.test(name) && plain.length && !near(kcal, middle(plain)))
    return `${name} has ${kcal} kcal, and plainly it has ${middle(plain)} (${plain.join(', ')})`;
  if (!SAYS_HOW.test(name) && !plain.length && alone) return `${name} has ${kcal} kcal, and no plain row to compare with`;
  if (!SAYS_WHERE.test(name) && !home.every((other) => near(kcal, other)))
    return `${name} is from a restaurant with ${kcal} kcal, and elsewhere it has ${home.join(' or ')}`;
  return null;
}
const against = (food) => ({
  name: food.name,
  kcal: round(food.kcal, 0),
  // What was decided by hand is not measured, or walked by the test.
  plain: food.byHand ? [] : food.plain.map((row) => round(row.kcal, 0)),
  home: food.home.map((row) => round(row.kcal, 0)),
  alone: food.open && !food.byHand,
});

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
 * A bare name stands only on a row that has about the calories of the plain food. A row that has not loses the name: a
 * mix of others is left out, any other one says what it is, and the name goes to a plainly cooked row that fits.
 */
function withBareNames(foods) {
  const byId = new Map(foods.map((food) => [food.id, food]));
  const out = new Set();
  const fits = (food, name) => !wrongName({ ...against(food), name, home: [], alone: false });
  for (const food of foods) {
    const bare = food.name;
    const said = food.saidAlready ? bare : saying(bare, food.added, food);
    if (said !== bare) {
      // A mix of the others, such as "Potato, NFS": they are in the list by their own names.
      if (food.mix && !food.everyday) out.add(food);
      food.name = said;
      food.key = keyOf(food.name);
      if (SAYS_HOW.test(bare)) continue;
    } else {
      // What has no plain row at all stays as it is, and the build asks for a decision.
      if (food.everyday || food.byHand || SAYS_HOW.test(bare) || !food.plain.length || fits(food, bare)) continue;
      if (/\bNFS\b|NS as to/.test(food.text)) out.add(food);
      else food.name = `${bare}, ${/fried/i.test(food.madeOf.join()) ? 'fried' : 'cooked'}`;
      food.key = keyOf(food.name);
    }
    const cooked = food.plain.filter(({ id, text }) => byId.has(id) && !/\braw\b/i.test(text)).map(({ id }) => byId.get(id));
    if (cooked.some((other) => other.everyday || other.name === bare)) continue;
    const [next] = cooked.filter((other) => fits(other, bare)).sort((a, b) => plainness(a) - plainness(b) || isBetter(a, b));
    if (!next) continue;
    next.before = next.name;
    next.name = bare;
    // It is now the food that is typed, so it is as usual as the row that had the name.
    next.usualAs = food.source;
    next.saidAlready = true;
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
      // A shop's name is no other word for a food: "donut" found coffee creamer.
      /dunkin/i.test(other) ||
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

/**
 * How usual a food is that nobody put in everyday.mjs. A food without a further word is asked for more, and one with
 * something added comes after the plain one.
 */
function rough({ source, usualAs = source, name, added }) {
  const parts = name.split(',').length;
  const usual = (usualAs === 'survey' ? 0.32 : 0.2) - 0.04 * (parts - 1) - (name.length > 45 ? 0.1 : 0);
  return round(Math.max(0.05, Math.min(usual, added.size ? 0.12 : 1)), 2);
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

/**
 * The list from rows of the three sources. Pure, so it can be tested on a handful of them. `byHand` holds the bare
 * names that were decided on by hand, by the source and words of their row.
 */
export function plainList(rows, everyday = EVERYDAY, byHand = everyday === EVERYDAY ? BY_HAND : {}) {
  const known = new Map(everyday.map((one) => [`${one.source}: ${one.text}`, one]));
  const used = new Set();
  let foods = [];
  const listed = [];
  const texts = new Set(rows.map(({ text }) => text));
  const byText = new Map(rows.filter(({ source }) => source === 'survey').map((row) => [row.text, row]));
  const all = rows.flatMap((row) => {
    const kcal = kcalOf(row.per100.kcal ?? null, row.per100.kj);
    return kcal === null ? [] : [{ ...row, kcal }];
  });
  const made = Map.groupBy(all, ({ text }) => sameFoodBy(text, MADE));
  const hasPlain = (row) =>
    made
      .get(sameFoodBy(row.text, MADE))
      ?.some((other) => !(other.madeOf ?? []).some(isAdded) && /no added fat/i.test(other.text));
  const seen = new Map();
  for (const row of all) row.added = additions(row, byText, hasPlain, seen);
  const addedTo = new Map(all.map((row) => [`${row.source}: ${row.text}`, row]));
  for (const row of rows) {
    const mine = known.get(`${row.source}: ${row.text}`);
    if (mine) used.add(mine);
    const kcal = kcalOf(row.per100.kcal ?? null, row.per100.kj);
    if (kcal === null || (!mine && !isHere(row))) continue;
    listed.push({ ...row, kcal });
    if (!mine && isMix(row.text, texts)) continue;
    let name = mine?.name ?? plainName(row.text);
    if (!name || (!mine && isTooFine(row, name))) continue;
    const full = addedTo.get(`${row.source}: ${row.text}`);
    // What was added goes into the name further down, where the name it loses finds another row.
    foods.push({
      ...full,
      name,
      mix: /\bNFS\b|NS as to fat/.test(row.text) && !!hasPlain(full),
      everyday: mine,
      byHand: byHand[`${row.source}: ${row.text}`],
      vague: vagueness(row.text),
      key: keyOf(name),
    });
  }
  const lost = everyday.filter((one) => !used.has(one));
  if (lost.length)
    throw new Error(`USDA has no such food any more: ${lost.map((one) => `${one.source}: ${one.text}`).join('; ')}`);

  compared(foods, made, listed);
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
    // Nuts roasted in oil have what dry roasted ones have.
    const dry = base.replace(/(,| with) fat\b|, with fat\b/, '');
    if (dry !== base && food.group.startsWith('Nuts') && isSame(food, best.get(keyOf(dry)))) return false;
    const faster = food.name.replace(', restaurant', ', fast food');
    if (faster !== food.name && isSame(food, best.get(keyOf(faster)))) return false;
    // The two older ways of naming go on for longer. Without its last words it can be a food that is here already.
    const parts = food.name.split(', ');
    return food.source === 'survey' || !parts.some((_, i) => i > 0 && isSame(food, best.get(keyOf(parts.slice(0, i).join(' ')))));
  });
  const decided = new Set(foods.map((food) => food.byHand && `${food.source}: ${food.text}`));
  const stale = Object.keys(byHand).filter((one) => !decided.has(one));
  if (stale.length) throw new Error(`Decided by hand, but not in the list: ${stale.join('; ')}`);
  const wrong = kept.flatMap((food) => wrongName(against(food)) ?? []);
  if (wrong.length) throw new Error(`A name says less than it has to: ${wrong.join('; ')}`);
  return kept
    .map((food) => {
      const { everyday: mine, per100 } = food;
      const measured = edible(
        handful(mine?.serving ? chosen(mine, servingsOf(food)) : usualOf(servingsOf(food), food.usualGrams), {
          kcal: food.kcal,
          carbs: per100.carbs,
          fat: per100.fat,
        }),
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
    .map(({ id, plain, home }) => JSON.stringify([id, plain, [...new Set(home)]]).replaceAll(',', ', '));
  return `[\n  ${rows.join(',\n  ')}\n]\n`;
}

/** The list as the app reads it: one line for each food, so that a new release shows as changed lines. */
export function plainFile(foods, release) {
  const rows = foods.map((food) =>
    JSON.stringify(COLUMNS.map((column) => (column === 'aka' ? food.aka.join(', ') : food[column]))),
  );
  return `{\n"source": "U.S. Department of Agriculture, FoodData Central",\n"release": ${JSON.stringify(release)},\n"columns": ${JSON.stringify(COLUMNS)},\n"foods": [\n${rows.join(',\n')}\n]\n}\n`;
}
