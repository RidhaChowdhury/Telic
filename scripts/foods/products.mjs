/**
 * Packaged foods that people ask for by the name of the brand: Oreo, and not "Chocolate sandwich cookies". The label
 * leaves the brand out of the name, so the plain kind of each gets its own name back here and comes first. Chosen by
 * hand, for the same reason as everyday.mjs.
 *
 * One line for a product: the brand | the whole name after packaged.mjs has cleaned it, as a pattern | the name we show.
 */
const LINES = String.raw`
CHEERIOS | (Toasted Whole Grain Oat |Breakfast )?Cereal | Cheerios Cereal
CHEERIOS | Honey Nut (Cheerios )?Cereal|Sweetened Whole Grain Oat Cereal, Honey Nut | Honey Nut Cheerios Cereal
OREO | Chocolate Sandwich Cookies | Oreo Cookies
OREO | Double Stuf Chocolate Sandwich Cookies | Oreo Double Stuf Cookies
NUTELLA | Hazelnut Spread with Cocoa(, Cocoa)?|Hazelnut Spread | Nutella Hazelnut Spread
M&M'S | Milk Chocolate Cand(y|ies)|Candies, Milk Chocolate | M&M's Milk Chocolate
M&M'S | Peanut (Milk )?Chocolate Cand(y|ies) | M&M's Peanut
M&M'S | Peanut Butter (Milk )?Chocolate Cand(y|ies) | M&M's Peanut Butter
REESE'S | (Milk Chocolate (&|and) )?Peanut Butter Cups | Reese's Peanut Butter Cups
CLIF BAR | (Chocolate Chip|Crunchy Peanut Butter|White Chocolate Macadamia Nut|Blueberry Crisp|Cool Mint Chocolate|Blueberry Almond Crisp) Energy Bars? | Clif Bar, $1
GATORADE | (Fruit Punch|Orange|Lemon-Lime|Cool Blue|Glacier Freeze|Glacier Cherry) Thirst Quencher | Gatorade, $1
DORITOS | Nacho Cheese (Flavored )?Tortilla Chips | Doritos Nacho Cheese Tortilla Chips
DORITOS | Cool Ranch (Flavored )?Tortilla Chips | Doritos Cool Ranch Tortilla Chips
CHEETOS | Crunchy Cheese Flavored Snacks | Cheetos Crunchy
CHEETOS | Puffs Cheese Flavored Snacks|Cheese Flavored (Puffs Snacks|Snacks Puffs) | Cheetos Puffs
CHEETOS | (Crunchy Flamin' Hot|Flamin' Hot Crunchy) Cheese Flavored Snacks | Cheetos Crunchy Flamin' Hot
RITZ | ((The )?Original )?Crackers( Original)? | Ritz Crackers
GOLDFISH | Cheddar Baked Snack Crackers | Goldfish Cheddar Crackers
LAY'S | (Classic )?Potato Chips(, Classic)? | Lay's Classic Potato Chips
POP-TARTS | Frosted (Strawberry|Brown Sugar Cinnamon|Blueberry|Cherry|Chocolate Fudge|S'mores) Toaster Pastries | Pop-Tarts, Frosted $1
CHOBANI | Plain Non-Fat Greek Yogurt|Non-Fat Plain Greek Yogurt | Chobani Greek Yogurt, Plain, Nonfat
CHOBANI | (Strawberry|Blueberry|Peach|Vanilla|Black Cherry) (on the Bottom |Blended )?(Non-Fat|Low-Fat|Nonfat|Lowfat) Greek Yogurt.* | Chobani Greek Yogurt, $1
QUEST | (Chocolate Chip Cookie Dough|Cookies & Cream) (Flavor )?Protein Bars? | Quest Protein Bar, $1
COCA-COLA | Cola|Soda|Soda, Cola | Coca-Cola
COKE ZERO | Zero (Calorie|Sugar) Cola | Coke Zero
COCA-COLA ZERO SUGAR | Zero (Calorie|Sugar) Cola | Coca-Cola Zero Sugar
DIET COKE | (Diet )?(Cola|Soda) | Diet Coke
PEPSI | Cola|Soda | Pepsi
DIET PEPSI | (Diet )?(Cola|Soda) | Diet Pepsi
SPRITE | (Lemon-Lime )?Soda(, Lemon-Lime)? | Sprite
DR PEPPER | Soda|Cola | Dr Pepper
MTN DEW | Soda | Mtn Dew
RED BULL | Energy Drink | Red Bull Energy Drink
SNICKERS | (Milk )?(Chocolate )?Bars?|Peanuts, Caramel, Nougat, Milk Chocolate Bar | Snickers Bar
TWIX | (Caramel )?(Milk Chocolate )?Cookie Bars?(, Caramel)? | Twix Bars
KIT KAT | (Crisp Wafers? in )?Milk Chocolate | Kit Kat
CHEEZ-IT | (Original )?Baked Snack Crackers(, Original)? | Cheez-It Crackers
PRINGLES | (The )?Original (Potato )?Crisps|(Potato )?Crisps,? Original | Pringles Original
EGGO | Homestyle Waffles | Eggo Homestyle Waffles
KRAFT | (Original )?Macaroni & Cheese Dinner | Kraft Macaroni & Cheese
`;

export const PRODUCTS = LINES.trim()
  .split('\n')
  .map((line) => {
    const [brand, ...rest] = line.split(' | ').map((part) => part.trim());
    return { brand, fits: new RegExp(`^(?:${rest.slice(0, -1).join('|')})$`, 'i'), name: rest.at(-1) };
  });

/** Other ways a brand is written, that the search can not work out from its name. */
export const ALSO = {
  "M&M'S": 'm&ms',
  'COCA-COLA': 'coke',
  'COKE ZERO': 'coca-cola zero',
  'DIET COKE': 'coca-cola light',
  'MTN DEW': 'mountain dew',
  '7UP': '7 up, seven up',
  'DR PEPPER': 'dr. pepper',
  "BEN & JERRY'S": 'ben and jerrys',
  "REESE'S": 'reeses',
  "LAY'S": 'lays',
  "KELLOGG'S": 'kelloggs',
  "CAMPBELL'S": 'campbells',
  'POP-TARTS': 'poptart',
  'CHEEZ-IT': 'cheezit, cheese it',
  "HERSHEY'S": 'hersheys',
  'HAAGEN-DAZS': 'häagen-dazs',
  "DUNKIN'": 'dunkin donuts',
};

/** The name this product is asked for by, or null when it is not one of them. A cola with next to no energy is another one. */
export function calledBy({ brand, name, per100 }, products = PRODUCTS) {
  const product = products.find(
    (one) => one.brand === brand.toUpperCase() && one.fits.test(name) && (per100 >= 15 || /diet|zero/i.test(one.name)),
  );
  return product ? name.replace(product.fits, product.name) : null;
}
