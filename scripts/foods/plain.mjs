/**
 * The plain foods that ship inside the app: USDA's survey foods, SR Legacy and Foundation Foods as one list. The foods
 * people log most are picked by hand in everyday.mjs. Every other row keeps USDA's own description as its name.
 * assets/foods/README.md says how the file is read.
 */
import { G_PER_OZ } from '../../src/domain/food/amount.ts';
import { words } from '../../src/domain/food/words.ts';
import { EVERYDAY, MAY_BE_LIGHT, needNotSay, WEIGHS } from './everyday.mjs';
import { additions, kept, lost, saying, tidy } from './names.mjs';
import { readCsv, readJson } from './sources.mjs';

const KJ_PER_KCAL = 4.184;
const MOST_SERVINGS = 5;
const MOST_AKA = 6;

/** Two rows with one name: the survey's stays, which was made from the newest numbers and has the best servings. */
const WINS = { survey: 0, legacy: 1, foundation: 2 };

const number = (text) => (text === undefined || text === null || text === '' ? null : Number(text));
/** kcal as USDA states it. Turned from kJ only when that is all there is. Unknown stays null. */
const kcalOf = (kcal, kj) => kcal ?? (kj === null || kj === undefined ? null : kj / KJ_PER_KCAL);

/** USDA's numbers for the four things we show, and the two that explain energy, by the ids of each source. The survey uses the old numbers. */
const NUTRIENTS = {
  survey: { 208: 'kcal', 268: 'kj', 203: 'protein', 205: 'carbs', 204: 'fat', 221: 'alcohol', 291: 'fibre' },
  legacy: { 1008: 'kcal', 1062: 'kj', 1003: 'protein', 1005: 'carbs', 1004: 'fat', 1018: 'alcohol', 1079: 'fibre' },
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
        alcohol: amount(1018),
        fibre: amount(1079),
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
      // Their energy is a third away from what USDA says is in them, and nothing tells which of the two is right.
      /^Chicken spread$|^Seasoning mix, dry, taco, original$/,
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
/** SR Legacy has a cut up to ten times. What a shop sells is trimmed, and "all grades" is the middle of them. */
const TOO_FINE = /trimmed to 1\/|\b(choice|select|prime)\b|separable lean only|variety meats|America's Beef Roast/;
/** The survey tells dishes apart by all that is in them. A longer name does not fit on a phone, and nobody types it. */
const LONGEST_NAME = 100;
const isHere = ({ source, group, text }) =>
  !NOT_HERE[source].group.test(group) &&
  !NOT_HERE[source].text.some((not) => not.test(text)) &&
  (source !== 'legacy' || ((ONLY[group]?.test(text) ?? true) && !TOO_FINE.test(text)));

// ---------- servings ----------
const NO_SERVING =
  /\brecipe\b|^1 (whole pie|pie (crust|shell)|crust)\b|cubic inch|linear inch|surface inch|guideline amount|\bdrops?\b|^1 (fl oz|oz)\b|yields|oz, raw|\blb\b|pound|package|container|NLEA|quart|gallon|bunch|\bhead\b|\bloaf|cake \(|whole cake|racc|crate|case|100 calorie|school|^1 bird|\bbushel|refuse/i;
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

/** Nobody eats more grams at once, and a can of cola is the most of these. A meal has 700 kcal. */
const MOST_GRAMS = 400;
/**
 * Whether one person eats this at once: what one of each serving weighs, how many are eaten, and how much that is. A
 * serving nobody has weighed does not pass.
 */
export function servingFits([label, grams], usual) {
  const [lightest, heaviest, most] = WEIGHS[label.replace(/^1 /, '')] ?? [];
  return grams >= lightest && grams <= heaviest && usual <= most && grams * usual <= MOST_GRAMS;
}
/** How far the grams in everyday.mjs may be from USDA's own for the same words. */
const SAME_SERVING = 0.15;

/** The serving everyday.mjs asks for, and after it USDA's. */
function chosen({ name, serving: [label, grams], usual }, servings) {
  const usda = servings.filter(([said]) => said === label).map(([, one]) => one);
  if (usda.length && !usda.some((one) => Math.abs(grams - one) <= SAME_SERVING * one))
    throw new Error(`${name}: ${label} does not weigh ${grams} g. USDA has ${usda.join(', ')}`);
  if (!servingFits([label, grams], usual)) throw new Error(`${name}: nobody eats ${usual} x ${label} of ${grams} g at once`);
  const others = servings.filter(([said, one]) => said !== label && one !== grams);
  return { servings: [[label, grams], ...others].slice(0, MOST_SERVINGS), usual };
}

/** Nobody eats more at once: a whole sausage ring, a whole crust. And less than 5 kcal is a drink or a pinch. */
const AT_ONCE = [5, 700];
export const isHelping = (kcal) => kcal >= AT_ONCE[0] && kcal <= AT_ONCE[1];

/** The same servings, with one in front that a person would eat at once. */
export function edible({ servings, usual }, kcal) {
  const fits = ([, grams], times = 1) => (grams * times * kcal) / 100 <= AT_ONCE[1];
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

// ---------- a second look at the numbers ----------
const PARTS = ['protein', 'carbs', 'fat'];

/** How far energy may be from what protein, carbs, fat and alcohol add up to: in kcal, or by part. */
const ADDS_UP = { kcal: 20, part: 0.15 };
/** Foods whose energy USDA works out in another way, with the kcal it gives: we know why, and looked at each. */
export const ODD_ENERGY = new Map([
  // Sweet, but hardly digested: gum and sugar substitutes.
  [2710372, 268],
  [2710264, 0],
  [2710266, 0],
  // USDA counts less for the protein and starch of cocoa, sprouts, seaweed, fungi, bran, leavening and spices.
  [167567, 472],
  [169593, 228],
  [169594, 220],
  [172803, 53],
  [172804, 51],
  [172805, 97],
  [168427, 106],
  [170422, 124],
  [169284, 122],
  [168872, 246],
  [168418, 298],
  [170495, 290],
  [171315, 263],
  [171318, 237],
  // Lecithin is a fat with less energy than oil.
  [171426, 763],
]);
/** Whether energy fits what is in a food. Fibre may count for anything from nothing to as much as starch. */
export function energyFits({ kcal, protein, carbs, fat, alcohol, fibre }) {
  const most = 4 * (protein ?? 0) + 4 * (carbs ?? 0) + 9 * (fat ?? 0) + 7 * (alcohol ?? 0);
  const least = most - 4 * (fibre ?? 0);
  const room = Math.max(ADDS_UP.kcal, ADDS_UP.part * kcal);
  return kcal >= least - room && kcal <= most + room;
}

/** Why the energy of a food can not be right, or null. */
export function oddEnergy(food) {
  const known = ODD_ENERGY.get(food.id);
  if (energyFits(food)) return known === undefined ? null : `${food.name}: is no odd energy any more`;
  return known === food.kcal ? null : `${food.name}: ${food.kcal} kcal do not fit what is in it`;
}

/** How far the first row may be from the second: in energy, and in protein, carbs and fat by grams or by part. */
const NEAR = { kcal: 0.1, grams: 2, part: 0.15 };

/** What differs too much between two rows of one food, and by how much more or less the second has. */
export function apart(food, second) {
  const off = PARTS.filter((what) => {
    const [one, other] = [food[what] ?? 0, second[what] ?? 0];
    return Math.abs(one - other) > Math.max(NEAR.grams, NEAR.part * other) + 1e-9;
  });
  // Tea has 1 kcal or none.
  if (Math.abs(food.kcal - second.kcal) > Math.max(1, NEAR.kcal * second.kcal) + 1e-9) off.unshift('kcal');
  return Object.fromEntries(off.map((what) => [what, round((second[what] ?? 0) - (food[what] ?? 0), what === 'kcal' ? 0 : 1)]));
}
const inWords = (by) =>
  Object.entries(by)
    .map(([what, more]) => `${what} ${more > 0 ? '+' : ''}${more}`)
    .join(', ');

/** The numbers as the list holds them, so that the build and the test see the same difference. */
export const asShipped = (food) => ({
  kcal: round(food.kcal, 0),
  ...Object.fromEntries(PARTS.map((what) => [what, round(food[what], 1)])),
});

/**
 * Why the numbers of an everyday food are not what everyday.mjs says of them, or null. With a second row it says how far
 * the two are apart, without one what the energy is. So a reason stands for one difference, and not for any.
 */
export function numbersOff(mine, food, second) {
  if (mine.second === null) {
    if (!mine.reason) return 'has no second row and no reason';
    return mine.kcal === round(food.kcal, 0) ? null : `has ${round(food.kcal, 0)} kcal, not ${mine.kcal}`;
  }
  const by = apart(asShipped(food), asShipped(second));
  if (![...Object.keys(by), ...Object.keys(mine.by)].every((what) => by[what] === mine.by[what]))
    return `differs from its second row in (${inWords(by) || 'nothing'}), not in (${inWords(mine.by) || 'nothing'})`;
  return !mine.reason === !Object.keys(by).length ? null : 'needs a reason for what differs, and only for that';
}

const SEASONING = /^(salt|water|beverages, water|spices|oil or table fat)/i;
const mainOf = ({ madeOf }) => madeOf.filter((one) => !SEASONING.test(one));

/** Whether two rows are one sample with more or less water or salt: then all numbers are off by the same part. */
function isDiluted(one, other) {
  const pairs = PARTS.map((what) => [one[what] ?? 0, other[what] ?? 0]);
  // With one thing in it, as in oil or cola, there is nothing to compare it with.
  if (pairs.filter(([mine]) => mine >= 0.5).length < 2)
    return one.kcal === other.kcal && pairs.every(([mine, theirs]) => mine === theirs);
  const [most, theirs] = pairs.reduce((a, b) => (b[0] > a[0] ? b : a));
  const part = theirs / most;
  return Math.abs(1 - part) < 0.1 && pairs.every(([mine, its]) => Math.abs(mine * part - its) <= 0.015);
}

/** The rows a row is made of. `byText` has them by description. Two parts of USDA's data may use one description. */
function madeFrom(row, byText) {
  const main = mainOf(row);
  return main.map((text) => {
    const rows = byText.get(text) ?? [];
    const copied = main.length === 1 ? rows.filter((one) => isDiluted(one, row)) : [];
    return { text, rows: copied.length ? copied : rows };
  });
}
/** A row and all it is made of. */
function tracesOf(row, byText, seen = new Set()) {
  if (seen.has(row.id)) return seen;
  seen.add(row.id);
  for (const { text, rows } of madeFrom(row, byText))
    if (rows.length) rows.forEach((one) => tracesOf(one, byText, seen));
    else seen.add(text);
  return seen;
}
/** A row, and the row it is a copy of: made of that one thing, with a little salt or water. */
function samplesOf(row, byText, seen = new Set()) {
  if (seen.has(row)) return seen;
  seen.add(row);
  const from = madeFrom(row, byText);
  if (from.length === 1) from[0].rows.forEach((one) => samplesOf(one, byText, seen));
  return seen;
}

/** Whether a second row says anything: not when it shares an ingredient with the first, or is its sample under another name. */
export function isIndependent(food, second, byText = new Map()) {
  const traces = tracesOf(food, byText);
  if ([...tracesOf(second, byText)].some((one) => traces.has(one))) return false;
  const theirs = [...samplesOf(second, byText)];
  return ![...samplesOf(food, byText)].some((one) => theirs.some((other) => isDiluted(one, other)));
}

/** Words that say nothing about which food it is, and other names for one. */
const ANY_FOOD = new Set(
  'raw cooked fresh frozen canned dried dry boiled baked roasted grilled fried drained plain white whole ground meat only no not with without added fat salt and or in of'.split(
    ' ',
  ),
);
const ALSO_CALLED = { calamari: ['squid'], edamame: ['soybean'], soy: ['soymilk'] };
const foodWords = (text) => words(text).filter((word) => !ANY_FOOD.has(word));

/** What a second row is called or made of that has nothing of the food in it: turkey, for ground chicken. */
export function otherFood(mine, food, second, byText = new Map()) {
  const own = new Set(foodWords(`${mine.name} ${food.text}`).flatMap((word) => [word, ...(ALSO_CALLED[word] ?? [])]));
  const called = [...samplesOf(second, byText)].flatMap((row) => {
    const main = mainOf(row);
    return main.length === 1 ? [row.text, main[0]] : [row.text];
  });
  return called.find((text) => !foodWords(text).some((word) => own.has(word))) ?? null;
}

/** Why an everyday food may not ship as it is written in everyday.mjs, or null. */
export function whyNot(mine, food, second, byText) {
  const gone = lost(mine.name, food.says).filter((word) => !needNotSay(mine.section, word));
  if (gone.length) return `leaves out: ${gone.join(', ')}`;
  const helping = (mine.serving[1] * mine.usual * food.kcal) / 100;
  if (!isHelping(helping) && !(MAY_BE_LIGHT.includes(mine.section) && helping < AT_ONCE[0]))
    return `starts with ${round(helping, 0)} kcal`;
  if (mine.second !== null && !second) return `its second row ${mine.second} is gone`;
  if (second && !isIndependent(food, second, byText)) return `its second row ${mine.second} is the same sample`;
  const other = second && otherFood(mine, food, second, byText);
  if (other) return `its second row ${mine.second} is another food: ${other}`;
  return numbersOff(mine, food, second);
}

const round = (value, places) => (value === null || value === undefined ? null : Math.round(value * 10 ** places) / 10 ** places);

const JOINS = new Set(['and', 'or', 'of', 'the', 'a', 'in', 'with']);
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

/** How usual a food is that nobody picked. Every one of them comes after an everyday food that fits as well. */
const RARE = { survey: 0.06, legacy: 0.03, foundation: 0.03 };

/** The list from rows of the three sources. Pure, so it can be tested on a handful of them. */
export function plainList(rows, everyday = EVERYDAY) {
  const picked = new Map(everyday.map((one) => [one.id, one]));
  const surveyByText = new Map(rows.filter(({ source }) => source === 'survey').map((row) => [row.text, row]));
  const all = rows.map((row) => {
    const { per100 } = row;
    const added = additions(row, surveyByText);
    // USDA counts carbs as what is left when all else is taken away, which can come out just under 0.
    const carbs = per100.carbs && Math.max(0, per100.carbs);
    const says = kept(saying(row.text, added));
    return { ...row, ...per100, kcal: kcalOf(per100.kcal ?? null, per100.kj), carbs, says, usda: saying(tidy(row.text), added) };
  });
  const byText = Map.groupBy(all, ({ text }) => text);
  const foods = all.filter(({ kcal }) => kcal !== null);
  const byId = new Map(foods.map((food) => [food.id, food]));
  const wrong = everyday.flatMap((mine) => {
    const why = byId.has(mine.id)
      ? whyNot(mine, byId.get(mine.id), byId.get(mine.second), byText)
      : `USDA has no ${mine.id} any more`;
    return why ? [`${mine.name}: ${why}`] : [];
  });
  if (wrong.length) throw new Error(wrong.join('\n'));

  const listed = new Map();
  const here = foods.filter((food) => picked.has(food.id) || (food.usda.length <= LONGEST_NAME && isHere(food)));
  const rank = (food) => (picked.has(food.id) ? -1 : WINS[food.source]);
  for (const food of here.sort((a, b) => rank(a) - rank(b) || a.id - b.id)) {
    const mine = picked.get(food.id);
    const name = mine?.name ?? food.usda;
    const key = words(name).join(' ');
    if (!listed.has(key)) listed.set(key, { ...food, name, mine });
    else if (mine) throw new Error(`Two everyday foods are called ${name}`);
  }
  const list = [...listed.values()]
    .map(({ mine, ...food }) => {
      const { kcal, carbs, fat } = food;
      const servings = servingsOf(food);
      const helping = mine
        ? chosen(mine, servings)
        : edible(handful(usualOf(servings, food.usualGrams), { kcal, carbs, fat }), kcal);
      return {
        id: food.id,
        name: food.name,
        kcal: round(kcal, 0),
        protein: round(food.protein, 1),
        carbs: round(carbs, 1),
        fat: round(fat, 1),
        ...helping,
        popularity: mine?.popularity ?? RARE[food.source],
        aka: mine?.aka ?? otherWords(food.name, food.also),
        says: food.says,
        text: food.text,
        second: mine && byId.get(mine.second),
        alcohol: round(food.alcohol, 1),
        fibre: round(food.fibre, 1),
      };
    })
    .sort((a, b) => b.popularity - a.popularity || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id - b.id));
  const odd = list.flatMap((food) => oddEnergy(food) ?? []);
  if (odd.length) throw new Error(odd.join('\n'));
  return list;
}

export async function readPlain({ survey, legacy, foundation }) {
  return [...(await readFoods(survey, 'survey')), ...(await readFoods(legacy, 'legacy')), ...(await readFoundation(foundation))];
}

/** The columns of a row in assets/foods/plain.json, in this order. */
const COLUMNS = ['id', 'name', 'kcal', 'protein', 'carbs', 'fat', 'servings', 'usual', 'popularity', 'aka'];

/**
 * What the test holds the list to, since it has none of USDA's rows: the numbers of the second row of each everyday
 * food, the alcohol and fibre of the foods whose energy does not add up without them, the ids whose description is one word, and the words a name must keep, each with the ids that have them.
 */
export function checksOf(foods) {
  const byId = [...foods].sort((a, b) => a.id - b.id);
  const bare = (food) => ({ ...food, alcohol: null, fibre: null });
  const says = Object.groupBy(
    byId.filter((food) => food.says.length),
    (food) => food.says.join(', '),
  );
  return {
    seconds: byId.filter(({ second }) => second).map(({ id, second }) => [id, second.id, ...Object.values(asShipped(second))]),
    fuels: byId
      .filter((food) => !energyFits(bare(food)) && energyFits(food))
      .map(({ id, alcohol, fibre }) => [id, alcohol, fibre]),
    says: Object.fromEntries(Object.entries(says).map(([said, all]) => [said, all.map(({ id }) => id)])),
    oneWord: byId.filter(({ text }) => !/\s/.test(text)).map(({ id }) => id),
  };
}

/** The list as the app reads it: one line for each food, so that a new release shows as changed lines. */
export function plainFile(foods, release) {
  const rows = foods.map((food) =>
    JSON.stringify(COLUMNS.map((column) => (column === 'aka' ? food.aka.join(', ') : food[column]))),
  );
  return `{\n"source": "U.S. Department of Agriculture, FoodData Central",\n"release": ${JSON.stringify(release)},\n"columns": ${JSON.stringify(COLUMNS)},\n"foods": [\n${rows.join(',\n')}\n]\n}\n`;
}
