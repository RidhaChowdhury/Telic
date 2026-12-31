import { barcode, type Packaged } from './food-server';

/**
 * FOOD-023: 50 everyday US foods, 36 typed and 14 scanned. Packaged and restaurant foods only, because plain ones such as
 * an egg are found on the phone. The names are real products. Their numbers are round samples and the barcodes are made up,
 * so a list with real barcodes has to be read off real packages (docs/build/PHONE_CHECKS.md).
 */
type Row = readonly [typed: string, name: string, brand: string, serving: string, kcal: number, proteinG: number];

const TYPED: readonly Row[] = [
  ['cheerios', 'Cheerios', 'General Mills', '1.5 cups', 140, 5],
  ['frosted flakes', 'Frosted Flakes', "Kellogg's", '1 cup', 130, 2],
  ['raisin bran', 'Raisin Bran', "Kellogg's", '1 cup', 190, 5],
  ['instant oatmeal', 'Instant Oatmeal, Maple', 'Quaker', '1 packet', 160, 4],
  ['chobani', 'Greek Yogurt, Plain', 'Chobani', '1 cup', 120, 20],
  ['oreo', 'Oreo Cookies', 'Nabisco', '3 cookies', 160, 1],
  ['ritz crackers', 'Ritz Crackers', 'Nabisco', '5 crackers', 80, 1],
  ['goldfish', 'Goldfish Cheddar', 'Pepperidge Farm', '55 pieces', 140, 3],
  ['doritos nacho cheese', 'Doritos Nacho Cheese', 'Frito-Lay', '12 chips', 150, 2],
  ['cheetos', 'Cheetos Crunchy', 'Frito-Lay', '21 pieces', 160, 2],
  ['tortilla chips', 'Tortilla Chips', 'Tostitos', '7 chips', 140, 2],
  ['clif bar', 'Clif Bar, Chocolate Chip', 'Clif', '1 bar', 250, 10],
  ['protein bar', 'Protein Bar, Cookies and Cream', 'Quest', '1 bar', 190, 21],
  ['jif', 'Creamy Peanut Butter', 'Jif', '2 tbsp', 190, 7],
  ['nutella', 'Hazelnut Spread', 'Nutella', '2 tbsp', 200, 2],
  ['string cheese', 'String Cheese', 'Sargento', '1 stick', 80, 7],
  ['cottage cheese', 'Cottage Cheese, 2%', 'Daisy', '0.5 cup', 90, 13],
  ['almond milk', 'Almond Milk, Unsweetened', 'Silk', '1 cup', 30, 1],
  ['oat milk', 'Oat Milk, Original', 'Oatly', '1 cup', 120, 3],
  ['diet coke', 'Diet Coke', 'Coca-Cola', '1 can', 0, 0],
  ['gatorade', 'Lemon Lime Sports Drink', 'Gatorade', '1 bottle', 140, 0],
  ['tomato soup', 'Tomato Soup', "Campbell's", '1 can', 220, 4],
  ['ramen', 'Ramen Noodles, Chicken', 'Maruchan', '1 package', 370, 7],
  ['frozen pizza', 'Frozen Pizza, Pepperoni', 'DiGiorno', '1 slice', 310, 14],
  ['canned tuna', 'Canned Tuna in Water', 'StarKist', '1 can', 90, 20],
  ['black beans', 'Black Beans', "Bush's", '0.5 cup', 110, 7],
  ['CHILI', 'Chili with Beans', 'Hormel', '1 cup', 260, 16],
  ['big mac', 'Big Mac', "McDonald's", '1 burger', 590, 25],
  ['whopper', 'Whopper', 'Burger King', '1 burger', 670, 31],
  ['starbucks latte', 'Caffè Latte, 2% Milk', 'Starbucks', '1 grande', 190, 13],
  // The next six are typed the way people do, a little off the name on the package. A plain word search may miss them.
  ['mcdonalds fries', 'French Fries, Medium', "McDonald's", '1 serving', 320, 5],
  ['chick fil a sandwich', 'Chicken Sandwich', 'Chick-fil-A', '1 sandwich', 420, 29],
  ['m&ms', "M&M's Peanut", 'Mars', '1 pack', 250, 5],
  ['reeses', "Reese's Peanut Butter Cups", 'Hershey', '2 cups', 210, 5],
  ['pop tart', 'Pop-Tarts, Strawberry', "Kellogg's", '2 pastries', 370, 4],
  ['ben and jerrys', 'Cherry Garcia Ice Cream', "Ben & Jerry's", '0.66 cup', 340, 6],
];

const SCANNED: readonly Omit<Packaged, 'id' | 'barcode' | 'carbs' | 'fat' | 'grams'>[] = [
  ['Whole Wheat Bread', 'Dave’s Killer Bread', '1 slice', 110, 5],
  ['Flour Tortillas', 'Mission', '1 tortilla', 140, 4],
  ['Spaghetti', 'Barilla', '2 oz dry', 200, 7],
  ['Marinara Sauce', 'Rao’s', '0.5 cup', 90, 1],
  ['Hummus, Classic', 'Sabra', '2 tbsp', 70, 2],
  ['Mozzarella, Shredded', 'Kraft', '0.25 cup', 80, 6],
  ['Turkey Breast, Sliced', 'Oscar Mayer', '6 slices', 60, 10],
  ['Hot Dogs', 'Ball Park', '1 link', 170, 6],
  ['Veggie Burger', 'MorningStar Farms', '1 patty', 120, 10],
  ['Frozen Waffles', 'Eggo', '2 waffles', 180, 4],
  ['Trail Mix', 'Planters', '1 oz', 150, 4],
  ['Fig Newtons', 'Nabisco', '2 cookies', 100, 1],
  ['Orange Juice', 'Tropicana', '1 cup', 110, 2],
  ['Protein Shake, Chocolate', 'Premier Protein', '1 bottle', 160, 30],
].map(([name, brand, serving, kcal, protein]) => ({ name, brand, serving, kcal, protein }) as Packaged);

const blank = { grams: null, carbs: null, fat: null };

/** A restaurant's food is a dish with the chain's own numbers, not a package from USDA. */
const CHAINS = new Set(["McDonald's", 'Burger King', 'Starbucks', 'Chick-fil-A']);
const listed = (brand: string, i: number) =>
  CHAINS.has(brand)
    ? ({ id: `menu:91${String(i).padStart(4, '0')}`, source: 'chain', kind: 'dish' } as const)
    : { id: `fdc:91${String(i).padStart(4, '0')}` };

/** What somebody types or scans, and the food they mean. */
export const EVERYDAY: readonly { readonly typed?: string; readonly food: Packaged }[] = [
  ...TYPED.map(([typed, name, brand, serving, kcal, protein], i) => ({
    typed,
    food: { ...blank, ...listed(brand, i), barcode: null, name, brand, serving, kcal, protein },
  })),
  ...SCANNED.map((food, i) => ({
    food: {
      ...food,
      ...blank,
      id: `fdc:92${String(i).padStart(4, '0')}`,
      barcode: barcode(`099900001${String(i).padStart(2, '0')}`),
    },
  })),
];

/** 400 other foods the same list holds. None has every word of what is typed above, so none is what was meant. */
export const OTHERS: readonly Packaged[] = [
  'Crackers',
  'Soup',
  'Sandwich',
  'Cheese',
  'Milk',
  'Cookies',
  'Bar',
  'Beans',
  'Chips',
  'Fries',
].flatMap((what, w) =>
  Array.from({ length: 40 }, (_, i) => ({
    ...blank,
    id: `fdc:93${w}${String(i).padStart(3, '0')}`,
    barcode: barcode(`0999001${w}${String(i).padStart(3, '0')}`),
    name: `${what}, Homestyle No. ${i + 1}`,
    brand: ['Harbor Mill', 'Juniper Kitchen', 'Orto Lungo', 'Tuinhof'][i % 4]!,
    serving: '1 serving',
    kcal: 100 + i,
    protein: 3,
  })),
);
