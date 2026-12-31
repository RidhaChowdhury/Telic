/**
 * The plain foods people log most, chosen by hand. USDA counts how much of a food is eaten in a study, not how often it
 * is typed, and publishes no such count with these files, so what is usual is our own judgement and stands here in the
 * open. Every other food gets a rough number from how plain its name is (plain.mjs).
 *
 * One line for a food: how usual it is from 0 to 1 | USDA's own words, SR Legacy's after "legacy:" and Foundation
 * Foods' after "foundation:" | the name we show |
 * the usual serving, as USDA's words begin or with its grams | how many of them | other words that find it.
 * An empty field leaves the choice to plain.mjs. A line that finds nothing in USDA's files stops the build.
 */
const LINES = `
1 | legacy: Egg, whole, raw, fresh | Egg, large | egg=50 | 2 | eggs, whole egg, raw egg
.93 | Egg, whole, boiled or poached | Hard-boiled egg | egg=50 | 2 | boiled egg, poached egg, soft boiled egg, eggs
.85 | Egg, whole, fried, NS as to fat type | Fried egg | egg=46 | 2 | eggs, sunny side up, over easy
.9 | Egg omelet or scrambled egg, no added fat | Scrambled eggs | egg=55 | 2 | omelet, omelette, egg
.8 | legacy: Egg, white, raw, fresh | Egg white | egg white=33 | 3 | egg whites, liquid egg whites
.5 | legacy: Egg, yolk, raw, fresh | Egg yolk | egg yolk=17 | 1 | yolks
.3 | legacy: Milk, dry, nonfat, regular, with added vitamin A and vitamin D | Milk, dry, nonfat | | | milk powder, powdered milk, skim
.25 | legacy: Milk, dry, whole, with added vitamin D | Milk, dry, whole | | | milk powder, powdered milk
.95 | Milk, whole | Milk, whole | cup=244 | 1 | whole milk, full fat milk
.95 | Milk, reduced fat (2%) | Milk, 2% | cup=244 | 1 | reduced fat milk, two percent milk
.8 | Milk, low fat (1%) | Milk, 1% | cup=244 | 1 | low fat milk, lowfat milk
.85 | Milk, fat free (skim) | Milk, skim | cup=245 | 1 | fat free milk, nonfat milk
.8 | Almond milk, unsweetened | Almond milk, unsweetened | cup | 1 |
.75 | Almond milk, sweetened | Almond milk, sweetened | cup | 1 |
.75 | Oat milk | Oat milk | cup | 1 | oatmilk
.7 | Soy milk, unsweetened | Soy milk, unsweetened | cup | 1 | soymilk
.65 | Chocolate milk, NFS | Chocolate milk | cup | 1 |
.7 | Cream, half and half | Half and half | tbsp=15 | 2 | coffee creamer
.7 | legacy: Cream, fluid, heavy whipping | Heavy cream | tbsp=15 | 1 | heavy whipping cream
.6 | Coffee creamer, liquid, flavored | Coffee creamer, flavored | tbsp=15 | 1 | coffee mate
.9 | Yogurt, Greek, nonfat milk, plain | Greek yogurt, plain, nonfat | container=170 | 1 | fat free greek yoghurt
.85 | Yogurt, Greek, whole milk, plain | Greek yogurt, plain, whole milk | container=170 | 1 | full fat greek yoghurt
.8 | Yogurt, Greek, low fat milk, plain | Greek yogurt, plain, low fat | container=170 | 1 | 2% greek yoghurt
.75 | Yogurt, Greek, nonfat milk, fruit | Greek yogurt with fruit, nonfat | container=150 | 1 | greek yoghurt
.75 | Yogurt, whole milk, plain | Yogurt, plain, whole milk | cup | 1 | yoghurt, full fat
.7 | Yogurt, low fat milk, fruit | Yogurt with fruit, low fat | container=170 | 1 | yoghurt, strawberry yogurt
.7 | Yogurt, nonfat milk, plain | Yogurt, plain, nonfat | cup | 1 | yoghurt, fat free
.85 | Cheese, Cheddar | Cheddar cheese | slice=21 | 1 |
.8 | Cheese, Mozzarella, part skim | Mozzarella cheese, part skim | oz=28 | 1 | string cheese, shredded mozzarella
.7 | Cheese, Swiss | Swiss cheese | slice=21 | 1 |
.75 | Cheese, American | American cheese | slice=21 | 1 | cheese slice, kraft single
.7 | Cheese, Parmesan, hard | Parmesan cheese | tbsp=5 | 1 |
.7 | Cheese, Feta | Feta cheese | oz=28 | 1 | crumbled feta
.5 | Cheese, goat | Goat cheese | oz=28 | 1 |
.7 | legacy: Cheese, cream | Cream cheese | tbsp=14.5 | 2 | philadelphia
.8 | Cheese, cottage, creamed, large or small curd | Cottage cheese | cup | 0.5 | full fat
.8 | Cheese, cottage, low fat | Cottage cheese, low fat | cup | 0.5 | 2% 1%
.55 | Cheese, Ricotta | Ricotta cheese | cup | 0.25 |
.85 | Butter, stick | Butter | tbsp | 1 |
.65 | Sour cream, regular | Sour cream | tbsp | 2 |
.6 | Ice cream, vanilla | Ice cream, vanilla | cup=133 | 1 |
.55 | Ice cream, chocolate | Ice cream, chocolate | cup=133 | 1 |
.98 | Chicken breast, baked, broiled, or roasted, skin not eaten, from raw | Chicken breast, roasted | breast=140 | 1 | baked chicken breast, cooked, skinless
.95 | legacy: Chicken, broiler or fryers, breast, skinless, boneless, meat only, cooked, grilled | Grilled chicken breast | breast=140 | 1 | cooked, skinless, grilled chicken
.85 | legacy: Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw | Chicken breast, raw | breast=174 | 1 | uncooked, skinless
.7 | legacy: Chicken, broilers or fryers, dark meat, thigh, meat only, raw | Chicken thigh, raw | thigh=149 | 1 | uncooked, skinless
.5 | legacy: Chicken, broilers or fryers, thigh, meat and skin, raw | Chicken thigh, raw, with skin | thigh=193 | 1 | uncooked
.8 | Chicken thigh, baked, broiled, or roasted, skin not eaten, from raw | Chicken thigh, roasted | thigh=65 | 1 | baked, cooked, skinless
.6 | Chicken drumstick, baked, broiled, or roasted, skin eaten, from raw | Chicken drumstick, roasted, with skin | | | chicken leg
.65 | Chicken wing, baked, broiled, or roasted, from raw | Chicken wings, roasted | | | baked
.7 | Chicken, NS as to part, rotisserie, skin not eaten | Rotisserie chicken, without skin | cup=135 | 1 | roast chicken
.6 | Chicken, ground | Ground chicken, cooked | patty | 1 |
.75 | Chicken nuggets, NFS | Chicken nuggets | nugget | 6 |
.65 | Chicken tenders or strips, breaded, from frozen | Chicken tenders | strip | 3 | chicken strips, chicken fingers
.6 | Chicken or turkey salad, made with mayonnaise | Chicken salad | cup | 0.5 |
.9 | Turkey, light meat, roasted, skin not eaten | Turkey breast, roasted | oz=28 | 3 | roast turkey, cooked, turkey light meat
.8 | Turkey, ground | Ground turkey, cooked | patty=85 | 1 |
.75 | legacy: Turkey, Ground, raw | Ground turkey, raw | oz=28 | 4 | uncooked
.75 | Turkey, prepackaged or deli, luncheon meat | Turkey, deli sliced | slice | 3 | lunch meat, turkey breast slices, cold cuts
.75 | Ham, prepackaged or deli, luncheon meat | Ham, deli sliced | slice | 3 | lunch meat, cold cuts
.85 | Beef, ground | Ground beef, cooked | patty=85 | 1 | hamburger meat, mince
.85 | legacy: Beef, ground, 90% lean meat / 10% fat, patty, cooked, broiled | Ground beef, 90% lean, cooked | oz=28 | 4 | hamburger patty, mince, lean
.8 | legacy: Beef, ground, 80% lean meat / 20% fat, patty, cooked, broiled | Ground beef, 80% lean, cooked | oz=28 | 4 | hamburger patty, mince
.75 | legacy: Beef, ground, 93% lean meat / 7% fat, raw | Ground beef, 93% lean, raw | oz=28 | 4 | mince, uncooked
.7 | legacy: Beef, ground, 80% lean meat / 20% fat, raw | Ground beef, 80% lean, raw | oz=28 | 4 | mince, uncooked
.75 | Beef, steak, sirloin, NS as to fat eaten | Sirloin steak, cooked | oz=28 | 6 | beef steak
.75 | Beef, steak, ribeye, NS as to fat eaten | Ribeye steak, cooked | oz=28 | 8 | rib eye, beef steak
.5 | foundation: Beef, top sirloin steak, raw | Top sirloin steak, raw | oz=28.3 | 4 | uncooked, beef
.6 | Beef, steak, strip, NS as to fat eaten | Strip steak, cooked | oz=28 | 8 | new york strip, beef steak
.8 | Beef, steak, NFS | Steak, cooked | oz=28 | 6 | beef steak
.6 | Beef, roast | Roast beef | oz=28 | 3 | beef roast, cooked
.6 | Beef, prepackaged or deli, luncheon meat | Roast beef, deli sliced | slice | 3 | lunch meat, cold cuts
.65 | Pork, chop, NS as to fat eaten | Pork chop, cooked | | | grilled, baked
.65 | Pork, tenderloin | Pork tenderloin, cooked | oz=28 | 4 | pork loin, roasted
.6 | Pork, carnitas | Pulled pork | cup | 0.75 | carnitas
.85 | Pork bacon, smoked or cured, cooked | Bacon, cooked | slice=8 | 2 | strips
.55 | Turkey bacon, cooked | Turkey bacon, cooked | slice | 2 | strips
.65 | Pork sausage | Breakfast sausage, cooked | link | 2 | pork sausage patty, links
.65 | Hot dog, NFS | Hot dog, without bun | hot dog=57 | 1 | frankfurter, wiener
.6 | Hot dog sandwich, NFS, on white bun | Hot dog on a bun | | | frankfurter
.55 | Pepperoni, NFS | Pepperoni | slice | 10 |
.5 | Salami, NFS | Salami | slice | 3 |
.8 | legacy: Fish, salmon, Atlantic, farmed, cooked, dry heat | Salmon, cooked | oz=28 | 5 | baked, grilled, roasted, fillet
.7 | legacy: Fish, salmon, Atlantic, farmed, raw | Salmon, raw | oz=28 | 6 | uncooked, fillet
.7 | legacy: Fish, tuna, light, canned in water, drained solids (Includes foods for USDA's Food Distribution Program) | Tuna, canned in water | can=165 | 0.5 | canned tuna, tuna fish, tinned
.55 | legacy: Fish, tuna, light, canned in oil, drained solids | Tuna, canned in oil | can=171 | 0.5 | canned tuna, tuna fish, tinned
.6 | Tuna salad, made with mayonnaise | Tuna salad | cup | 0.5 |
.6 | legacy: Fish, tilapia, cooked, dry heat | Tilapia, cooked | fillet=87 | 1 | baked, grilled
.6 | legacy: Fish, cod, Atlantic, cooked, dry heat | Cod, cooked | oz=28 | 5 | baked, grilled
.7 | Shrimp, steamed or boiled | Shrimp, cooked | oz=28 | 3 | prawns, steamed, boiled
.45 | legacy: Fish, fish sticks, frozen, prepared | Fish sticks | stick=28 | 4 | fish fingers
.65 | Soybean curd | Tofu | cup=248 | 0.5 | bean curd
.55 | legacy: Edamame, frozen, prepared | Edamame, shelled | cup=155 | 0.5 | soybeans
.4 | legacy: Tempeh | Tempeh | cup=166 | 0.5 |
.6 | Veggie burger patty, no bun | Veggie burger patty | patty | 1 | plant based burger
.6 | Hummus, plain | Hummus | tbsp | 2 |
.92 | Rice, white, cooked, no added fat | White rice, cooked | cup | 1 | steamed rice, jasmine, basmati
.85 | Rice, brown, cooked, no added fat | Brown rice, cooked | cup | 1 | steamed rice
.6 | legacy: Rice, white, long-grain, regular, raw, unenriched | White rice, dry | cup=185 | 0.25 | uncooked rice, raw rice
.6 | Rice, fried, NFS | Fried rice | cup | 1 |
.7 | Quinoa, no added fat | Quinoa, cooked | cup | 1 |
.45 | Couscous, plain, cooked | Couscous, cooked | cup | 1 |
.35 | legacy: Quinoa, uncooked | Quinoa, uncooked | cup | 0.25 | dry quinoa, raw
.85 | Pasta, cooked | Pasta, cooked | cup=140 | 1 | spaghetti, noodles, penne, macaroni
.65 | legacy: Pasta, dry, unenriched | Pasta, dry | oz=28 | 2 | spaghetti, uncooked pasta, penne, macaroni
.55 | Pasta, whole grain, cooked | Whole wheat pasta, cooked | cup=140 | 1 | spaghetti, whole grain
.6 | Pasta with tomato-based sauce, home recipe | Pasta with tomato sauce | cup=250 | 1 | spaghetti marinara
.65 | Pasta with tomato-based sauce and meat, home recipe | Spaghetti with meat sauce | cup=250 | 1 | bolognese, pasta
.75 | Macaroni or noodles with cheese | Mac and cheese | cup | 1 | macaroni and cheese
.55 | Lasagna with meat | Lasagna with meat | piece | 1 |
.88 | Oatmeal, regular or quick, made with water, no added fat | Oatmeal, cooked | cup=240 | 1 | porridge, oats, made with water
.82 | Oats, raw | Oats, dry | cup=80 | 0.5 | rolled oats, oatmeal, porridge, uncooked
.65 | Oatmeal, instant, plain, made with water, no added fat | Instant oatmeal, cooked | packet=165 | 1 | porridge, instant oats
.55 | Oatmeal, instant, maple flavored, no added fat | Instant oatmeal, maple and brown sugar | packet=165 | 1 | porridge
.65 | Cereal, granola | Granola | cup | 0.5 | muesli
.55 | Cereal, corn flakes, flavored | Frosted corn flakes | cup | 1 | frosted flakes, cereal
.5 | legacy: Soup, ramen noodle, any flavor, dry | Ramen noodles, dry | package=85 | 1 | instant noodles
.65 | Cereal, corn flakes, plain | Corn flakes | cup | 1 | cereal
.5 | Cereal, O's, plain | Oat rings cereal | cup | 1 | cheerios style, o's
.5 | Cereal, bran flakes, flavored | Bran flakes with raisins | cup | 1 | raisin bran, cereal
.85 | Bread, white | Bread, white | slice | 1 | white bread, toast, sandwich bread
.88 | Bread, whole wheat | Bread, whole wheat | slice | 1 | wheat bread, toast, brown bread
.7 | Bread, sour dough | Bread, sourdough | slice | 1 | sour dough, toast
.6 | Bread, multigrain | Bread, multigrain | slice | 1 | toast, whole grain
.55 | Bread, rye | Bread, rye | slice | 1 | toast
.55 | Bread, naan | Naan | piece | 1 | naan bread, flatbread
.55 | Bread, pita | Pita bread | pita | 1 | flatbread
.75 | Bagel | Bagel, plain | bagel=105 | 1 |
.65 | Muffin, English | English muffin | muffin | 1 |
.65 | Tortilla, flour | Flour tortilla | medium tortilla=45 | 1 | wrap, soft taco
.65 | Tortilla, corn | Corn tortilla | medium tortilla=28 | 2 |
.55 | Croissant | Croissant | croissant | 1 |
.5 | Roll, white, hamburger bun | Hamburger bun | bun | 1 | burger bun, roll
.65 | Pancakes, plain | Pancakes | medium pancake | 2 | hotcakes, flapjacks
.55 | Waffle, plain, frozen | Waffle | waffle | 1 |
.55 | French toast, plain | French toast | slice | 2 |
.45 | Biscuit, NFS | Biscuit | biscuit | 1 |
.45 | Cornbread, prepared from mix | Cornbread | piece | 1 |
1 | Banana, raw | Banana | banana=118 | 1 | bananas
.98 | Apple, raw | Apple | apple=182 | 1 | apples
.88 | Strawberries, raw | Strawberries | cup | 1 | strawberry
.88 | Blueberries, raw | Blueberries | cup | 0.5 | blueberry
.7 | Raspberries, raw | Raspberries | cup | 0.5 | raspberry
.6 | Blackberries, raw | Blackberries | cup | 0.5 | blackberry
.8 | Orange, raw | Orange | orange=154 | 1 | oranges
.65 | Clementine, raw | Clementine | clementine=85 | 1 | mandarin, cutie
.8 | Grapes, raw | Grapes | cup | 1 |
.7 | Watermelon, raw | Watermelon | cup | 1 |
.65 | Pineapple, raw | Pineapple | cup | 1 |
.7 | Mango, raw | Mango | cup=165 | 1 |
.65 | Peach, raw | Peach | peach=150 | 1 | peaches
.65 | Pear, raw | Pear | pear=180 | 1 | pears
.55 | Plum, raw | Plum | plum=75 | 1 | plums
.6 | Kiwi fruit, raw | Kiwi | kiwi=75 | 1 | kiwifruit
.6 | Cherries, raw | Cherries | cup | 1 |
.6 | Cantaloupe, raw | Cantaloupe | cup | 1 | melon
.55 | Grapefruit, raw | Grapefruit | grapefruit=308 | 0.5 |
.5 | Lemon, raw | Lemon | lemon=65 | 1 |
.45 | Lime, raw | Lime | lime=65 | 1 |
.6 | Raisins | Raisins | box=43 | 1 |
.55 | Date | Dates | date | 2 |
.5 | legacy: Dates, medjool | Dates, medjool | date=24 | 2 |
.4 | Pomegranate, raw | Pomegranate | cup | 0.5 | seeds
.5 | Applesauce, unsweetened | Applesauce, unsweetened | cup | 0.5 |
.9 | Avocado, raw | Avocado | avocado=150 | 0.5 | avocados
.6 | Guacamole, NFS | Guacamole | tbsp | 4 |
.82 | Broccoli, fresh, cooked, no added fat | Broccoli, cooked | cup | 1 | steamed broccoli
.72 | Broccoli, raw | Broccoli, raw | cup | 1 | florets
.8 | Carrots, raw | Carrots, raw | carrot=61 | 1 | carrot, baby carrots
.6 | Carrots, fresh, cooked, no added fat | Carrots, cooked | cup | 0.5 | carrot
.78 | Spinach, raw | Spinach, raw | cup=30 | 2 | baby spinach
.6 | Spinach, fresh, cooked, no added fat | Spinach, cooked | cup | 0.5 |
.8 | Tomatoes, raw | Tomato | tomato=123 | 1 | tomatoes
.75 | Cucumber, raw | Cucumber | cup | 0.5 |
.75 | Onions, raw | Onion, raw | onion=110 | 0.5 | onions
.65 | Lettuce, raw | Lettuce | cup | 1 |
.65 | Romaine lettuce, raw | | cup | 2 |
.7 | Peppers, sweet, red, raw | Red bell pepper, raw | pepper=119 | 1 | capsicum
.65 | Peppers, sweet, green, raw | Green bell pepper, raw | pepper=119 | 1 | capsicum
.65 | Mushrooms, raw | Mushrooms, raw | cup | 1 |
.65 | Celery, raw | Celery | stalk | 2 | celery sticks
.6 | Kale, raw | Kale, raw | cup | 1 |
.55 | Cauliflower, fresh, cooked, no added fat | Cauliflower, cooked | cup | 1 |
.65 | Green beans, fresh, cooked, no added fat | Green beans, cooked | cup | 1 | string beans
.65 | Asparagus, fresh, cooked, no added fat | Asparagus, cooked | spear | 6 |
.55 | Brussels sprouts, fresh, cooked, no added fat | Brussels sprouts, cooked | cup | 1 |
.55 | Summer squash, yellow or green, fresh, cooked, no added fat | Zucchini, cooked | cup | 1 | courgette, summer squash
.6 | Green peas, frozen, cooked, no added fat | Peas, green, cooked | cup | 0.5 |
.65 | Corn, fresh, cooked, no added fat | Corn, cooked | cup | 0.5 | sweetcorn
.45 | Garlic, raw | Garlic | clove | 1 | garlic clove
.6 | Lettuce, salad with assorted vegetables including tomatoes and/or carrots, no dressing | Garden salad, no dressing | cup | 2 | side salad, green salad, salad
.6 | Caesar salad, with romaine, no dressing | | cup | 2 |
.45 | Coleslaw | Coleslaw | cup | 0.5 |
.82 | Potato, baked, peel eaten | Potato, baked, with skin | potato=173 | 1 | jacket potato
.7 | Potato, boiled, from fresh, peel not eaten, no added fat | Potato, boiled | cup | 1 | boiled potatoes
.75 | Potato, mashed, NFS | Mashed potatoes | cup | 1 |
.82 | Potato, french fries, fast food | French fries, fast food | medium=145 | 1 | fries, chips
.7 | Potato, french fries, from frozen, baked | French fries | cup=60 | 2 | fries, chips, from the freezer, oven
.5 | Potato tots, frozen, baked | Potato tots | cup | 0.5 | tater tots, oven
.75 | Sweet potato, baked, no added fat | Sweet potato, baked | | |
.5 | Potato, hash brown, NFS | Hash browns | | |
.6 | Potato salad with egg, made with mayonnaise | Potato salad | cup | 0.5 |
.7 | Potato chips, plain | Potato chips | chip=2 | 15 | crisps, chips
.7 | Black beans, from canned, no added fat | Black beans, cooked | cup | 0.5 | canned
.65 | Chickpeas, from canned, no added fat | Chickpeas, cooked | cup | 0.5 | garbanzo beans, canned
.6 | Lentils, from dried, no added fat | Lentils, cooked | cup | 0.5 |
.55 | Kidney beans, from canned, no added fat | Kidney beans, cooked | cup | 0.5 | canned
.55 | Pinto beans, from canned, no added fat | Pinto beans, cooked | cup | 0.5 | canned
.55 | Refried beans | Refried beans | cup | 0.5 |
.5 | Baked beans | Baked beans | cup | 0.5 |
.85 | Almonds, unroasted | Almonds | almond=1.2 | 23 |
.6 | legacy: Nuts, cashew nuts, raw | Cashews | oz=28 | 1 | cashew nuts
.6 | Walnuts, excluding honey roasted | Walnuts | oz=28 | 1 |
.5 | Pecans, unroasted | Pecans | oz=28 | 1 |
.6 | legacy: Nuts, pistachio nuts, dry roasted, with salt added | Pistachios | oz=28 | 1 | shelled
.65 | Peanuts, roasted, salted | Peanuts, roasted | oz=28 | 1 |
.55 | Mixed nuts, NFS | Mixed nuts | oz=28 | 1 |
.92 | Peanut butter | Peanut butter | tbsp | 2 | pb
.65 | Almond butter | Almond butter | tbsp | 2 |
.6 | Chia seeds | Chia seeds | tbsp=12 | 1 |
.4 | Sunflower seeds, plain, salted | Sunflower seeds, salted | oz=28 | 1 |
.4 | legacy: Seeds, flaxseed | Flaxseed, ground | tbsp=7 | 1 | flax seed, linseed
.5 | Trail mix, NFS | Trail mix | cup | 0.25 |
.85 | Olive oil | Olive oil | tbsp | 1 | evoo, extra virgin
.5 | Vegetable oil, NFS | Vegetable oil | tbsp | 1 | cooking oil
.5 | Coconut oil | Coconut oil | tbsp | 1 |
.4 | Canola oil | Canola oil | tbsp | 1 |
.7 | Mayonnaise, regular | Mayonnaise | tbsp | 1 | mayo
.7 | Honey | Honey | tbsp | 1 |
.6 | Sugar, white, granulated or lump | Sugar | tsp | 1 | white sugar, table sugar
.5 | Sugar, brown | Brown sugar | tsp | 1 |
.6 | legacy: Syrups, maple | Maple syrup | tbsp=20 | 2 |
.6 | Jam or jelly, NFS | Jam or jelly | tbsp | 1 | jam, jelly, strawberry preserves
.65 | Ketchup | Ketchup | tbsp | 1 | catsup, tomato sauce
.5 | Mustard | Mustard | tsp=5 | 1 | yellow mustard
.5 | Soy sauce | Soy sauce | tbsp | 1 |
.5 | Barbecue sauce | Barbecue sauce | tbsp | 2 | bbq sauce
.55 | Hot pepper sauce | Hot sauce | tsp=5 | 1 |
.6 | Salsa, NFS | Salsa | tbsp | 2 | pico de gallo
.65 | Ranch dressing | Ranch dressing | tbsp | 2 |
.45 | Italian dressing, made with vinegar and oil | Italian dressing | tbsp | 2 |
.4 | Caesar dressing | Caesar dressing | tbsp | 2 |
.45 | Pesto sauce | Pesto | tbsp | 2 |
.5 | Spaghetti sauce | Pasta sauce, tomato | cup | 0.5 | marinara, spaghetti sauce
.4 | Gravy, beef | Beef gravy | cup | 0.25 |
.85 | Pizza, cheese, from restaurant or fast food, medium crust | Pizza, cheese | medium slice=107 | 2 | pizza slice
.8 | Pizza with pepperoni, from restaurant or fast food,  medium crust | Pizza, pepperoni | medium slice=111 | 2 | pizza slice
.75 | Hamburger, NFS | Hamburger | hamburger | 1 | burger
.75 | Cheeseburger, NFS | Cheeseburger | cheeseburger | 1 | burger
.5 | Turkey sandwich on wheat | Turkey sandwich on wheat | sandwich=115 | 1 |
.55 | Peanut butter and jelly sandwich, NFS | Peanut butter and jelly sandwich | sandwich | 1 | pbj, pb&j
.5 | Grilled cheese sandwich, NFS | Grilled cheese sandwich | sandwich | 1 | toastie
.5 | Tuna salad sandwich on white | Tuna salad sandwich on white | sandwich=180 | 1 |
.55 | Burrito, NFS | Burrito | | |
.55 | Burrito, chicken, with beans and rice, cheese | Burrito, chicken, with beans, rice and cheese | | |
.6 | Taco, NFS | Taco | | |
.5 | Quesadilla, cheese only | Quesadilla, cheese | | |
.6 | Chili with meat and beans | Chili with beans | cup | 1 | chili con carne, chilli
.55 | Sushi, NFS | Sushi | piece | 6 | sushi roll, maki
.5 | Soup, chicken noodle | Chicken noodle soup | cup | 1 |
.45 | Soup, tomato, canned | Tomato soup | cup | 1 |
.5 | Soup, ramen noodles, water added | Ramen noodles | | |
.45 | Egg roll, with chicken or turkey | | | |
.4 | Pad Thai with chicken | Pad thai with chicken | cup | 1 |
.4 | Chicken curry | Chicken curry | cup | 1 |
.4 | Stew, beef | Beef stew | cup | 1 |
.98 | Coffee, brewed | Coffee, black | cup=240 | 1 | brewed coffee
.7 | Coffee, Latte | Latte | cup=240 | 1.5 | cafe latte, caffe latte
.55 | Coffee, Cappuccino | Cappuccino | cup=240 | 1 |
.55 | Coffee, espresso | Espresso | | |
.5 | Iced Coffee, brewed | Iced coffee, black | cup=240 | 1.5 |
.7 | Tea, hot, leaf, black | Tea, black | cup=240 | 1 | hot tea
.6 | Tea, hot, leaf, green | Tea, green | cup=240 | 1 | hot tea
.75 | Water, tap | Water | cup=240 | 1 | tap water, bottled water
.75 | Orange juice, 100%, NFS | Orange juice | cup | 1 | oj
.6 | Apple juice, 100% | Apple juice | cup | 1 |
.7 | Soft drink, cola | Cola | can | 1 | coke, pepsi, soda, soft drink
.65 | Soft drink, cola, diet | Diet cola | can | 1 | diet coke, diet pepsi, coke zero, soda, soft drink
.55 | Soft drink, fruit flavored, caffeine free | Lemon-lime soda | can | 1 | sprite, 7up, soft drink, fruit soda
.55 | Sports drink, NFS | Sports drink | cup=240 | 1.5 | gatorade, powerade
.5 | Energy Drink | Energy drink | can | 1 | red bull, monster
.5 | Lemonade, fruit juice drink | Lemonade | cup=248 | 1 |
.7 | Beer | Beer | can | 1 | lager
.55 | Beer, light | Light beer | can | 1 | lite beer
.65 | Wine, red | Wine, red | glass=147 | 1 |
.64 | Wine, white | Wine, white | glass=147 | 1 |
.4 | Vodka | Vodka | shot=42 | 1 |
.4 | Whiskey | Whiskey | shot=42 | 1 | whisky, bourbon, scotch
.35 | Margarita | Margarita | | |
.4 | Hard seltzer | Hard seltzer | can | 1 |
.6 | Fruit smoothie, NFS | Fruit smoothie | cup | 1 |
.45 | Hot chocolate / cocoa, NFS | Hot chocolate | cup | 1 | hot cocoa
.9 | Nutritional powder mix, whey based, NFS | Whey protein powder | scoop=32 | 1 | protein shake, protein powder, whey
.5 | Nutritional powder mix, protein, soy based, NFS | Soy protein powder | scoop=32 | 1 | protein shake, vegan
.7 | Nutritional drink or shake, high protein, ready-to-drink, NFS | Protein shake, ready to drink | bottle=325 | 1 | protein drink
.7 | Nutrition bar or meal replacement bar, NFS | Protein bar | bar=60 | 1 | nutrition bar
.6 | Cereal or Granola bar, NFS | Granola bar | bar | 1 | cereal bar
.65 | Dark chocolate candy | Dark chocolate | square=10 | 3 |
.6 | Chocolate candy | Milk chocolate | square=10 | 4 | chocolate bar
.65 | Cookie, chocolate chip | Chocolate chip cookie | medium cookie=30 | 1 | biscuit
.45 | Cookie, oatmeal | Oatmeal cookie | medium cookie=30 | 1 |
.45 | Cookie, brownie, NS as to icing | Brownie | | |
.45 | Doughnut, yeast type | Doughnut | | | donut, glazed
.45 | Muffin, fruit | | | | blueberry muffin
.5 | Popcorn, air-popped, no butter added | Popcorn, air-popped | cup=8 | 3 |
.45 | Popcorn, microwave, butter flavored | | cup | 3 |
.55 | Tortilla chips, plain | Tortilla chips | chip=2 | 14 | corn chips
.5 | Pretzels, hard, plain, salted | Pretzels | oz=28 | 1 |
.4 | Rice cake | Rice cake | rice cake=9 | 1 | rice cakes
.45 | Crackers, NFS | Crackers | cracker | 5 |
.45 | Crackers, cheese (Goldfish) | Goldfish crackers | cup | 0.5 | cheese crackers, cheddar
.5 | Cheese flavored corn snacks (Cheetos) | Cheese puffs | cup | 1 | cheetos, cheese curls, crunchy cheese snacks
.5 | Nutrition bar (Clif Bar) | Energy bar | bar=68 | 1 | clif bar
.45 | Chocolate candy, candy shell | Candy-coated chocolate | | | m&ms, chocolate candy
.45 | Crackers, saltine | Saltine crackers | cracker | 5 |
.4 | Beef jerky | Beef jerky | oz=28 | 1 |
.35 | Cheesecake, plain | Cheesecake | | |
.35 | Pie, apple | Apple pie | | |
.45 | legacy: Wheat flour, white, all-purpose, unenriched | Flour, all-purpose | cup=125 | 0.25 | white flour, plain flour, wheat
.35 | Pickles, dill | Dill pickle | | | pickles
.35 | Olives, black | Black olives | olive | 5 |
.45 | legacy: Sauerkraut, canned, solids and liquids | Sauerkraut | cup | 0.5 |
.4 | Kimchi | Kimchi | cup | 0.5 |
.4 | Soup, miso or tofu | Miso soup | cup | 1 |
.45 | Wonton, dumpling or pot sticker, steamed | Dumplings, steamed | | | potstickers, gyoza, wonton
.55 | legacy: Falafel, home-prepared | Falafel | patty=17 | 4 |
.45 | legacy: Mollusks, octopus, common, cooked, moist heat | Octopus | oz=28 | 3 |
.45 | legacy: Chicken, liver, all classes, cooked, simmered | Chicken liver | oz=28 | 3 |
.45 | legacy: Cowpeas, common (blackeyes, crowder, southern), mature seeds, cooked, boiled, without salt | Blackeyed peas | cup | 0.5 | cowpeas, black-eyed peas
.45 | Fish, catfish, steamed | Catfish | | |
.5 | Water, carbonated, plain | Sparkling water | can=360 | 1 | seltzer, club soda, carbonated water
.5 | Cake or cupcake, NFS | Cake | | |
.45 | Cranberries, raw | Cranberries | cup | 0.5 |
.3 | Chicken, NS as to part, grilled without sauce, skin not eaten | Chicken, grilled with fat | piece | 1 |
.45 | Fish, NS as to type, steamed | Fish | | |
.4 | legacy: Mollusks, oyster, eastern, wild, cooked, moist heat | Oysters | | |
.4 | legacy: Barley, pearled, cooked | Barley, cooked | cup | 1 | pearl barley
.4 | legacy: Pumpkin, cooked, boiled, drained, without salt | Pumpkin, cooked | cup | 0.5 |
`;

const parts = (line) => line.split('|').map((part) => part.trim());

export const EVERYDAY = LINES.trim()
  .split('\n')
  .map((line) => {
    const [popularity, from, name, serving, usual, aka] = parts(line);
    const [, other, text] = /^(?:(legacy|foundation): )?(.*)$/.exec(from);
    return {
      popularity: Number(popularity),
      source: other ?? 'survey',
      text,
      name: name || null,
      serving: serving || null,
      usual: usual ? Number(usual) : null,
      aka: aka ? aka.split(',').map((word) => word.trim()) : [],
    };
  });
