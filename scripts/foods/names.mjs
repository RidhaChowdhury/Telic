/**
 * USDA's names turned into names people say. "Beans, black, mature seeds, cooked, boiled, without salt" is black beans,
 * cooked. Several rows can come out with the same name. That is wanted: plain.mjs keeps the best one of them.
 *
 * What stands before the first comma counts most in the search (docs/specs/food.md, section C), so that is the food,
 * and how it was made comes after it.
 */

/**
 * Said about the numbers, not about the food. A word that changes the calories does not belong here: boiled peanuts have
 * half of what roasted ones have, and fries from a restaurant a third more than fries from the freezer.
 */
const SAYS_NOTHING = [
  /^NFS$/,
  /^NS as to/,
  /^no added fat$/,
  /^100%$/,
  /^mature seeds?$/,
  /^drained( solids)?$/,
  /^without salt( added)?$/,
  /^no salt added$/,
  /^without added salt$/,
  /^solids and liquids$/,
  /^all (types|varieties|areas|grades|classes)$/,
  /^commercial(ly prepared)?$/,
  /^commercial varieties$/,
  /^regular$/,
  /^(un)?enriched$/,
  /^with(out)? added (ascorbic acid|vitamin|calcium)/,
  /^mixed species$/,
  /^(dry|moist) heat$/,
  /^broilers or fryers$/,
  /^separable lean and fat$/,
  /^trimmed to/,
  /^(choice|select|prime)$/,
  /^bone(less|-in)$/,
  /^lip[- ]o(n|ff)$/,
  /^fluid$/,
  /^salad or cooking$/,
  /^year round average$/,
  /^includes (skin|from concentrate)/,
  /^from (raw|fresh|dried)$/,
  /^NS$/,
  /^fresh$/,
  /^plain or buttermilk$/,
  /^ready-to-(serve|drink|eat)$/,
  /^prepared with (tap )?water$/,
  /^whole ground$/,
  /^type of kernels unspecified$/,
  /^salt added in processing$/,
  /^made from home recipe( or purchased at (a )?bakery)?$/,
  /^wild caught$/,
  /^from pre-cooked$/,
  /^with(out)? added vitamin/,
  /^fortified/,
  /^original seasoning$/,
  /^as purchased$/,
  /^unspecified$/,
  /^not specified$/,
  /^no (sauce|potatoes)$/,
];

/** The words of a part, said shorter. */
const SHORTER = [
  // With barbecue sauce, which the survey's own name does not say.
  [/^Beef, shortribs$/, 'Beef short ribs, with barbecue sauce'],
  [/^Pork, ribs$/, 'Pork ribs, with barbecue sauce'],
  [/^Ribs, NFS$/, 'Ribs, with barbecue sauce'],
  [/^Fish, cake or patty/, 'Fish cake'],
  // The head of a name is what a search weighs most: "chips" are not the rice ones first.
  [/^Chips, rice$/, 'Rice chips'],
  [/^Pork, pickled pork hocks/, 'Pickled pork hocks'],
  // Names of 1980 for foods that are sold by another one now.
  [/^Peppers, (?:sweet|bell), (\w+)/, (_, colour) => `${capital(colour)} bell pepper`],
  [/^Beans, snap, green/, 'Green beans'],
  // "Beans, yellow" are another bean, one that is dried.
  [/^Beans, snap, yellow/, 'Wax beans'],
  [/^Corn, sweet, (yellow and white kernels|yellow|white)/, 'Corn'],
  [/^Lettuce, cos or romaine/, 'Romaine lettuce'],
  [/^Cabbage, chinese \(pak-choi\)|^Cabbage, bok choy/, 'Bok choy'],
  [/^Cabbage, chinese \(pe-tsai\)|^Cabbage, napa/, 'Napa cabbage'],
  [/^Cowpeas(, common)? \([^)]*\)/, 'Blackeyed peas'],
  [/^Broadbeans( \(fava beans\))?/, 'Fava beans'],
  [/^Hyacinth-beans/, 'Hyacinth beans'],
  [/^Coriander \(cilantro\) leaves/, 'Cilantro'],
  [/^Litchis/, 'Lychees'],
  [/^Carambola, \(starfruit\)/, 'Starfruit'],
  [/^Pummelo/, 'Pomelo'],
  [/^Kiwifruit( \(kiwi\))?, green(, peeled)?/, 'Kiwi'],
  [/^Catsup/, 'Ketchup'],
  [/^Plums, dried \(prunes\)(, uncooked)?/, 'Prunes'],
  [/^Chard, swiss/, 'Swiss chard'],
  [/^Radishes, oriental/, 'Daikon radish'],
  [/^Fish, flatfish \([^)]*\)/, 'Flounder or sole'],
  [/^Lentils, pink or red/, 'Red lentils'],
  [/^Lentils, raw$/, 'Lentils, dry'],
  // The same bean is sold fresh, with 90 kcal, and dried, with 340. "Raw" alone does not say which one is weighed.
  [/, mature seeds, raw\b/, ', dry'],
  [/, immature seeds(?=, (frozen|canned))/, ''],
  [/, immature seeds\b/, ', fresh'],
  [/\b(mature )?cooked, boiled\b/, 'cooked'],
  [/\bdark meat, (?=thigh|drumstick)/, ''],
  // Where it was made says how much fat is in it. plain.mjs drops it again when that makes no difference.
  [/, (?:from )?(?:fast food|restaurant)(?: ?\/ ?| or )(?:restaurant|fast food)\b/, ', restaurant'],
  [/, from (fast food|restaurant)\b/, ', $1'],
  [/, (?:home|prepared from) recipe(?=,|$)/, ', homemade'],
  [
    /^Spices, pepper, (red or cayenne|black|white)/,
    (_, kind) => (kind === 'red or cayenne' ? 'Cayenne pepper' : `${capital(kind)} pepper`),
  ],
  [/^Melons, (cantaloupe|casaba|honeydew)/, (_, kind) => (kind === 'casaba' ? 'Casaba melon' : capital(kind))],
  [/^Peas, edible-podded/, 'Snow peas'],
  [/^Alcoholic beverage, distilled, all \(gin, rum, vodka, whiskey\)/, 'Gin, rum, vodka or whiskey'],
  [/^Alcoholic beverage, distilled, /, ''],
  [/^Ginger root/, 'Ginger'],
  [/^Fish, white\b/, 'White fish'],
  [/^Dried fruit|^Dried, fruit/, 'Fruit, dried'],
  [/^Mung beans, mature seeds, sprouted/, 'Bean sprouts'],
  [/^Candy, cotton\b|^Cotton candy/, 'Cotton candy'],
  [/^Spaghetti, spinach/, 'Spinach spaghetti'],
  [/, white or NFS\b/, ', white'],
  [/^Tomato, paste/, 'Tomato paste'],
  [/^Tomato, puree/, 'Tomato puree'],
  [/^Tomato, sauce/, 'Tomato sauce'],
  [/^Lunchmeat, /, ''],
  [/^Egg, whole, cooked, hard-boiled/, 'Hard-boiled egg'],
  [/^(Cookies?), .*(without lemon juice).*/, '$1, ladyfingers'],
  [
    / ?\((skim|fat free or skim|Includes foods[^)]*|may [^)]*|includes [^)]*|liquid [^)]*|non-[^)]*|decorticated|purchased[^)]*)\)/g,
    '',
  ],
  [/\bbaked, broiled, or roasted\b/g, 'roasted'],
  [/\bbaked or broiled\b/g, 'baked'],
  [/\bskin not eaten\b/g, 'without skin'],
  [/\bskin eaten\b/g, 'with skin'],
  [/\bskin \/ coating not eaten\b/g, 'without the coating'],
  [/\b(, )?skin \/ coating eaten\b/g, ''],
  [/\blean only eaten\b/g, 'lean only'],
  [/, lean and fat eaten\b/g, ''],
  [/\bgrilled without sauce\b/g, 'grilled'],
  [/\bpeel not eaten\b/g, 'without peel'],
  [/\bpeel eaten\b/g, 'with peel'],
  [/\bfat added\b/g, 'with butter or oil'],
  [/\bcooked, with butter or oil\b/g, 'cooked with butter or oil'],
  // One row has no comma between the two.
  [/\b(boneless )?separable lean only\b/g, (_, boneless) => (boneless ? 'boneless, lean only' : 'lean only')],
  [/\bmeat only\b/g, 'without skin'],
  [/\bmeat and skin\b/g, 'with skin'],
  [
    /\bcooked, (roasted|broiled|braised|grilled|fried|stewed|baked|poached|scrambled|steamed|simmered|microwaved|pan-fried|pan-broiled|pan-browned|sauteed)\b/g,
    '$1',
  ],
  [/\bchicken or turkey\b/gi, (m) => (m[0] === 'C' ? 'Chicken' : 'chicken')],
  [/\bham or pork\b/gi, (m) => (m[0] === 'H' ? 'Pork' : 'pork')],
  [/\bbeef or pork\b/gi, (m) => (m[0] === 'B' ? 'Beef' : 'beef')],
  [/\bvenison or deer\b/gi, (m) => (m[0] === 'V' ? 'Venison' : 'venison')],
  [/ (including|excluding) carrots,? broccoli,?( and\/or| and)? ?dark- ?green leafy/g, ''],
  [/;? ?no potatoes,?/g, ','],
  [/ with assorted vegetables (including|excluding) tomatoes and(\/or)? carrots/g, ' with vegetables'],
  [/, with or without other vegetables/g, ''],
  [/\btomato and\/or carrots\b/g, 'tomato and carrots'],
  [/\bsoy-based sauce\b/g, 'soy sauce'],
  [/\btomato-based sauce\b/g, 'tomato sauce'],
  [/\b(\d+)% lean( meat)? ?\/ ?\d+% fat\b/g, '$1% lean'],
  [/\b(\d+)% lean, \d+% fat\b/g, '$1% lean'],
  [/\bsulfured, |, sulfured\b/g, ''],
  [/, ready-to-heat\b/g, ', packaged'],
  [/, mature seeds\b/g, ''],
  [/\bon white bread\b/g, 'on white'],
  [/\bon wheat bread\b/g, 'on wheat'],
  [/\b(low ?fat|reduced fat|whole|nonfat|non-dairy) milk, (plain|fruit|flavors other than fruit)/g, '$1, $2'],
  [/\bflavors other than fruit\b/g, 'flavored'],
  [/\bflavors other than chocolate\b/g, 'not chocolate'],
  [/ and\/or /g, ' or '],
  [/;/g, ','],
];

/** The kind of food that USDA puts first and nobody says. The food is the next part. */
const KIND_FIRST =
  /^(Fish|Nuts|Seeds|Spices|Snacks?|Beverages?|Alcoholic beverages?|Candies|Candy|Crustaceans|Mollusks|Game meat ?|Leavening agents|Sweeteners?|Frozen novelties|Cereals( ready-to-eat)?|Cereal|Soft drink|Desserts)$/i;
/** After these the next part can be only a way to make it. Then the kind has to stay: "Fish, raw", "Cereal, multigrain". */
const MAY_STAY = /^(Fish|Candy|Cereal|Soft drink)$/;
const NO_FOOD =
  /^(raw|canned|dried|fried|steamed|smoked|pickled|grilled|roasted|cooked|stick|diet|flavored|other|crunch|multigrain|reduced|plain|puffs|K's|O's|fruit(?! snacks)|with|coated|mint|non chocolate|baked|hard|chocolate flavored|cream|pepper type|frosted|sugar free|liquid)\b/i;
/** A part of a bird is said with the bird: "Chicken breast". */
const BIRD = /^(Chicken|Turkey|Duck|Goose)$/;
const PART_OF_BIRD = /^(breast|thigh|drumstick|leg|wing|wings|liver|heart|gizzard|skin|dark meat|light meat|back)$/i;

/** "Soup, lentil" is lentil soup. The value is what the word becomes when it is said last. */
const SAID_LAST = {
  Soup: 'soup',
  Cheese: 'cheese',
  Cookie: 'cookie',
  Cookies: 'cookies',
  'Cake or cupcake': 'cake',
  Cake: 'cake',
  Pie: 'pie',
  Cobbler: 'cobbler',
  Crisp: 'crisp',
  Strudel: 'strudel',
  Muffin: 'muffin',
  Muffins: 'muffins',
  Crackers: 'crackers',
  Pudding: 'pudding',
  Puddings: 'pudding',
  Oil: 'oil',
  Sauce: 'sauce',
  Gravy: 'gravy',
  Syrups: 'syrup',
  Beans: 'beans',
  Mushrooms: 'mushrooms',
  Mushroom: 'mushrooms',
  Rice: 'rice',
  Wine: 'wine',
  Cabbage: 'cabbage',
  Peppers: 'peppers',
  Olives: 'olives',
  Milk: 'milk',
  Yogurt: 'yogurt',
  Noodles: 'noodles',
  Danish: 'danish',
  Bagel: 'bagel',
  Bagels: 'bagels',
  Peas: 'peas',
  Squash: 'squash',
  Salami: 'salami',
  Sausage: 'sausage',
  Bologna: 'bologna',
  Frankfurter: 'hot dog',
  Melons: 'melon',
  Lettuce: 'lettuce',
  Flour: 'flour',
  Dip: 'dip',
  Tortillas: 'tortillas',
  Tortilla: 'tortilla',
  Jams: 'jam',
  Potatoes: 'potatoes',
  Potato: 'potato',
  Toppings: 'topping',
  Topping: 'topping',
  Frostings: 'frosting',
  Tea: 'tea',
  'Soft drink': 'soda',
  'Pie fillings': 'pie filling',
  Doughnut: 'doughnut',
  Doughnuts: 'doughnuts',
  Pancakes: 'pancakes',
  Waffle: 'waffle',
  Turnover: 'turnover',
  Salad: 'salad',
  Seaweed: 'seaweed',
  Sugar: 'sugar',
  Sugars: 'sugar',
  Radishes: 'radishes',
  Onions: 'onions',
  Vinegar: 'vinegar',
  Mustard: 'mustard',
  Pears: 'pears',
  Pear: 'pear',
  Juice: 'juice',
};
/** For a word whose parts all stay behind it. */
const NONE = /^$/;
/** Said before the word it stands behind. Anything else stays where it is: "Rice, cooked", "Bread, toasted". */
const SAID_FIRST = {
  Rice: /^(white|brown|fried|wild|yellow|sweet|black|red)\b/i,
  Wine: /^(red|white|rose|sparkling|rice|dessert)$/i,
  Milk: /^(chocolate|strawberry|buttermilk)$/i,
  Yogurt: /^(Greek|frozen)$/i,
  Peppers: /^(red|green|yellow|jalapeno|hot chili|ancho|pasilla|serrano|banana|hungarian|poblano)$/i,
  Olives: /^(green|black|ripe)$/i,
  Tortilla: /^(corn|flour|whole wheat)$/i,
  Tortillas: /^(corn|flour)$/i,
  Potato: /^(french fries|mashed|scalloped|hash brown|home fries|tots|roasted)$/i,
  Potatoes: /^(mashed|scalloped|au gratin|hash brown|red|white|russet|french fried)$/i,
  Tea: /^(green|black|oolong|chamomile|herbal|kombucha|iced)$/i,
  Peas: /^(green|split|snow)$/i,
  Squash: /^(butternut|acorn|spaghetti|zucchini|hubbard|yellow|summer|winter|kabocha|delicata)$/i,
  Noodles: /^(egg|soba|somen|chow mein|udon|rice|ramen)$/i,
  Onions: /^(green|red|white|yellow|sweet|spring)/i,
  Cabbage: /^(red|green|savoy|napa|Chinese)$/i,
  Lettuce: /^(romaine|iceberg|butterhead|Boston|red leaf|green leaf|arugula)$/i,
  Melons: NONE,
  Sugar: /^(brown|white|powdered|turbinado|maple|coconut)$/i,
  Sugars: /^(brown|powdered|granulated|maple)$/i,
  Pancakes: /^(buckwheat|whole[- ]wheat|whole grain|blueberry|buttermilk)$/i,
  Waffle: /^(whole grain|chocolate|cinnamon|fruit)$/i,
  Bagel: /^(whole wheat|multigrain|oat bran|cinnamon.*|egg)$/i,
  Bagels: /^(whole.*|multigrain|oat bran|cinnamon.*|egg|wheat)$/i,
  Pear: /^Asian$/i,
  Pears: /^asian$/i,
  Salad: NONE,
  Beans: /^(?!snap|liquid|chili|with|baked|from|and)/i,
  Cheese: /^(?!spread|processed|pasteurized|imitation|with|as|food|product|ball|dry white)/i,
  Seaweed: /^(?!dried|raw|pickled|prepared)/i,
  Soup: /^(?!NFS|bisque|gazpacho|pho|stock|fruit$)/i,
  Oil: /^(?!or |industrial)/i,
  Sauce: /^(?!ready|homemade)/i,
  Mustard: NONE,
  'Soft drink': /^(pepper type|cream|fruit flavored|chocolate flavored)/i,
  Vinegar: /^/,
  Juice: /^/,
  Radishes: /^(?!raw)/i,
  Sausage: /^(Italian|Polish|pork|beef|turkey|chicken|smoked|breakfast|summer|vienna)/i,
  Flour: /^/,
  Cookies: /^(?!NFS|gluten)/i,
  Turnover: /^(?!or)/i,
};
/** What a second part becomes when it is said on its own. */
const WHOLE = {
  'french fries potato': 'French fries',
  'french fried potatoes': 'French fries',
  'hash brown potato': 'Hash browns',
  'hash brown potatoes': 'Hash browns',
  'home fries potato': 'Home fries',
  'tots potato': 'Tater tots',
  'mashed potato': 'Mashed potatoes',
  'scalloped potato': 'Scalloped potatoes',
  'roasted potato': 'Roasted potatoes',
  'zucchini squash': 'Zucchini',
  'arugula lettuce': 'Arugula',
  'kombucha tea': 'Kombucha',
  'buttermilk milk': 'Buttermilk',
  'chow mein noodles': 'Chow mein noodles',
  'cream soda': 'Cream soda',
  'pepper type soda': 'Pepper type soda',
  'torte cake': 'Torte',
  'shortcake cake': 'Shortcake',
  'cheesecake cake': 'Cheesecake',
};

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** A word that stood first had a capital only for that. */
const small = (text) =>
  /^[A-Z][a-z]/.test(text) &&
  !/^(French|Italian|Greek|Swiss|American|Mexican|Chinese|Japanese|Thai|Spanish|English|Irish|Danish|Cuban|Vienna|Boston|Caesar|Worcestershire|Brie|Gouda|Parmesan|Monterey|Colby|Muenster)\b/.test(
    text,
  )
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text;

/** What a butcher's label says for the cuts of SR Legacy, which names them by where they come from. */
const CUTS = {
  Beef: [
    [/top sirloin/, 'Top sirloin steak'],
    [/bottom sirloin.*tri-tip/, 'Tri-tip'],
    [/tenderloin/, 'Beef tenderloin'],
    [/rib ?eye(?!.*(cap|petite|filet))/, 'Ribeye steak'],
    [/top loin/, 'Strip steak'],
    [/flank/, 'Flank steak'],
    [/outside skirt/, 'Outside skirt steak'],
    [/inside skirt/, 'Inside skirt steak'],
    [/skirt/, 'Skirt steak'],
    [/t-bone/i, 'T-bone steak'],
    [/porterhouse/, 'Porterhouse steak'],
    [/brisket, whole/, 'Beef brisket'],
    [/brisket, flat half/, 'Beef brisket, flat cut'],
    [/rib, shortribs/, 'Beef short ribs'],
    [/chuck eye/, 'Chuck eye steak'],
    [/top blade/, 'Flat iron steak'],
    [/chuck, blade roast/, 'Chuck roast'],
    [/chuck for stew|stew/, 'Beef stew meat'],
    [/eye of round/, 'Eye of round'],
    [/top round/, 'Top round'],
    [/bottom round/, 'Bottom round'],
    [/hanger/, 'Hanger steak'],
    [/shank/, 'Beef shank'],
    [/variety meats.*liver/, 'Beef liver'],
    [/variety meats.*heart/, 'Beef heart'],
    [/variety meats.*kidney/, 'Beef kidney'],
    [/variety meats.*tongue/, 'Beef tongue'],
    [/variety meats.*tripe/, 'Beef tripe'],
  ],
  Pork: [
    [/tenderloin/, 'Pork tenderloin'],
    // From blade to sirloin a chop goes from 170 to 255 kcal. The one from the middle is what is sold as a pork chop.
    [/loin, center loin \(chops\)/, 'Pork chop'],
    [/loin, center rib \(.*roasts\)/, 'Pork loin roast'],
    [/sirloin tip roast/, 'Pork sirloin tip roast'],
    [/shoulder, blade/, 'Pork shoulder'],
    [/spareribs/, 'Pork spareribs'],
    [/backribs/, 'Pork baby back ribs'],
    [/belly/, 'Pork belly'],
    [/leg \(ham\)/, 'Fresh ham'],
    [/variety meats.*liver/, 'Pork liver'],
    [/variety meats.*feet/, "Pig's feet"],
    [/variety meats.*chitterlings/, 'Chitterlings'],
  ],
  Lamb: [
    [/^Lamb, leg, shank half/, 'Leg of lamb shank half'],
    [/^Lamb, leg, sirloin half/, 'Leg of lamb sirloin half'],
    [/^Lamb, leg/, 'Leg of lamb'],
    [/^Lamb, loin/, 'Lamb loin chop'],
    [/^Lamb, rib/, 'Lamb rib chop'],
    [/^Lamb, shoulder/, 'Lamb shoulder'],
    [/^Lamb, foreshank/, 'Lamb shank'],
    [/cubed for stew/, 'Lamb stew meat'],
    [/variety meats.*liver/, 'Lamb liver'],
  ],
  Veal: [
    [/leg, top round/, 'Veal cutlet'],
    [/^Veal, loin/, 'Veal loin chop'],
    [/^Veal, rib/, 'Veal rib chop'],
    [/^Veal, shank/, 'Veal shank'],
    [/^Veal, shoulder/, 'Veal shoulder'],
    [/variety meats.*liver/, 'Veal liver'],
  ],
};
const HOW = /^(raw|roasted|broiled|braised|grilled|fried|stewed|simmered|pan-fried|pan-broiled|lean only|cooked)$/;
/** The cut of an SR Legacy meat, or null for one that no shop sells by that name. */
export function cutName(text) {
  const cut = CUTS[text.split(',')[0]]?.find(([from]) => from.test(text))?.[1];
  return cut ?? null;
}

/** Beef, pork, lamb and veal: the animal and the cut are said together, "Pork chop", "Ribeye steak". */
function cutOfMeat(parts, text) {
  const [animal, second = '', ...rest] = parts;
  const cut = /separable lean|variety meats/.test(text) && cutName(text);
  if (cut) return [cut, ...parts.filter((part) => HOW.test(part))];
  // "Beef, potatoes, and vegetables" is a dish, not a cut.
  if (rest.some((part) => /^and /.test(part))) return parts;
  if (/^(ground)\b/.test(second)) return [`Ground ${animal.toLowerCase()}`, ...rest];
  if (/^steak$/.test(second)) {
    const [cut, ...more] = rest;
    if (cut && !/^(NFS|cooked|coated|with|lean)/.test(cut)) return [`${capital(cut)} steak`, ...more];
    // Only beef is meant when nothing else is said.
    return [animal === 'Beef' ? 'Steak' : `${animal} steak`, ...rest];
  }
  if (!second || /^(raw|cooked|lean only|roasted|NFS|cured|dried|corned)/.test(second)) return parts;
  return [`${animal} ${small(second)}`, ...rest];
}

/** What stands in brackets, when it is another name and not a number or a brand. */
const OTHER_NAME = / ?,? ?\((?=[a-z])[^)]*\)/g;
export const otherNames = (text) =>
  [...text.matchAll(OTHER_NAME)]
    .map(([all]) => all.replace(/^[ ,(]+|\)$/g, ''))
    .filter((name) => !/include|purchased|species|skim|solids/.test(name));

/** A USDA name as a person says it. `''` when nothing is left. */
export function plainName(text) {
  let said = text.replace(/\s+/g, ' ').trim();
  for (const [from, to] of SHORTER) said = said.replace(from, to);
  let parts = said
    .split(/, ?(?![^(]*\))/)
    .map((part) => part.trim())
    .filter((part, i, all) => part && all.indexOf(part) === i);
  const [first] = parts;
  // Of most foods fresh is what is meant. Of a bean it is the other one than the dry one.
  const isBean = /immature seeds/.test(text);
  parts = parts.filter(
    (part, i) => i === 0 || (isBean && part === 'fresh') || !SAYS_NOTHING.some((nothing) => nothing.test(part)),
  );
  // "Fish, noodles, and vegetables" is a dish with fish in it. Without its first word it has none.
  const isDish = parts.slice(2).some((part) => /^and /.test(part));
  if (KIND_FIRST.test(first) && parts[1] && !isDish && !(MAY_STAY.test(first) && NO_FOOD.test(parts[1]))) parts = parts.slice(1);
  if (/^(Beef|Pork|Lamb|Veal)$/.test(parts[0])) parts = cutOfMeat(parts, text);
  if (BIRD.test(parts[0]) && PART_OF_BIRD.test(parts[1])) parts.splice(0, 2, `${parts[0]} ${parts[1].toLowerCase()}`);
  // "Squash, winter, butternut" and "Tea, hot, leaf, black": the word that names it is not always the second.
  if (
    parts[0] === 'Squash' &&
    /^(winter|summer)$/.test(parts[1]) &&
    parts[2] &&
    !/^(raw|cooked|canned|frozen|all)/.test(parts[2])
  )
    parts.splice(1, 1);
  const last = SAID_LAST[parts[0]];
  const fits =
    SAID_FIRST[parts[0]] ??
    /^(?!raw|cooked|NFS|with|not |made|toasted|dry|canned|frozen|plain$|reduced|light$|gluten|chocolate or|low|un|bar\b)/i;
  if (last && parts[1] && fits.test(parts[1]) && !/^(restaurant|fast food|homemade)$/.test(parts[1])) {
    const second = small(parts[1]);
    const has = new RegExp(`\\b${last.replace(/s$/, '')}s?\\b`, 'i').test(second);
    // "White with chocolate icing" cake: the word goes in front of what it comes with.
    const both = has ? second : second.includes(' with ') ? second.replace(' with ', ` ${last} with `) : `${second} ${last}`;
    parts = [WHOLE[both.toLowerCase()] ?? both, ...parts.slice(2)];
  }
  // Another name in brackets goes to the words that also find it: otherNames below.
  return capital(
    parts
      .join(', ')
      .replace(OTHER_NAME, '')
      .replace(/ ,/g, ',')
      .replace(/(, )+/g, ', ')
      .replace(/[ ,.]+$/, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}
