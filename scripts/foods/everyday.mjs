/**
 * The foods people log most, picked by hand, and the only place a short name comes from. Every other food keeps USDA's
 * own description (names.mjs). USDA publishes no count of what people type, so what is usual is our own judgement.
 *
 * One line for a food: how usual it is from 0 to 1 | the name we show | the USDA id its numbers come from |
 * the first serving = its grams | how many of them one person eats | a second look at the numbers | other words that
 * find it. The second look is one of these:
 *
 *   2707154                            another USDA sample of the same food, and the two agree
 *   2707172 (carbs -2.6): the reason   another sample that has 2.6 g of carbs less, and why
 *   no second row (30 kcal): why       the energy, and why USDA has no other sample of it
 *
 * A name says what changes the numbers: raw or cooked, canned, the fat, the coating. The build stops when a row is gone,
 * when the numbers are not what the line says of them, when the second row is made of the same sample or of another
 * food, or when the name leaves out a word that matters.
 */
const LINES = `
## Eggs and dairy
1 | Egg, whole, raw | 171287 | egg=50 | 2 | 2707152 | eggs, large egg
.93 | Egg, hard-boiled | 173424 | egg=50 | 2 | 2707154 | boiled egg, soft boiled egg, eggs, poached egg
.8 | Egg, fried, with added fat | 2707162 | egg=55 | 2 | 173423 | sunny side up, over easy, eggs
.9 | Scrambled eggs, no added fat | 2707205 | egg=55 | 2 | 172186 | omelet, omelette
.8 | Egg white, raw | 172183 | egg white=33 | 3 | 2707168 | egg whites, liquid egg whites
.5 | Egg yolk, raw | 172184 | egg yolk=17 | 1 | 2707172 (carbs -2.6): USDA's older sample has 3.6 g of carbs, the newer 1 g | yolks
.95 | Milk, whole | 171265 | cup=244 | 1 | 746782 | whole milk, full fat milk
.95 | Milk, 2% | 2705386 | cup=244 | 1 | 172205 | reduced fat milk, two percent milk
.8 | Milk, 1% | 2705387 | cup=244 | 1 | 173441 | low fat milk, lowfat milk
.85 | Milk, skim | 2705388 | cup=245 | 1 | 173432 | fat free milk, nonfat milk
.5 | Chocolate milk, low fat | 170881 | cup=250 | 1 | no second row (64 kcal): all rows of it share one sample, and the other low fat one has less sugar
.7 | Half and half | 2705594 | tbsp=15 | 2 | no second row (131 kcal): all rows of the full fat one share one sample | single cream
.7 | Heavy cream | 170859 | tbsp=15 | 1 | 2705597 | heavy whipping cream, double cream
.6 | Coffee creamer, liquid, flavored | 2705601 | tbsp=15 | 1 | no second row (251 kcal): all rows of the full fat one share one sample
.9 | Greek yogurt, plain, nonfat | 170894 | container=170 | 1 | 330137 | fat free greek yoghurt
.85 | Greek yogurt, plain, whole milk | 171304 | container=170 | 1 | 2259794 | full fat greek yoghurt
.82 | Greek yogurt with fruit, nonfat, sweetened | 2705432 | container=150 | 1 | 330415 | strawberry greek yogurt
.75 | Yogurt, plain, whole milk | 2259793 | cup=245 | 1 | 171284 (kcal -16): USDA's newer sample is a richer yogurt than the older one | yoghurt, full fat yogurt
.7 | Yogurt with fruit, low fat, sweetened | 2705427 | container=170 | 1 | 170888
.7 | Yogurt, plain, nonfat | 2705420 | cup=245 | 1 | 170887 (kcal +6): the older sample was made with added milk solids | yoghurt, fat free yogurt
.85 | Cheddar cheese | 2705709 | slice=21 | 1 | 173414 | cheese
.75 | Mozzarella cheese, part skim | 171244 | oz=28 | 1 | 329370 | shredded mozzarella, string cheese
.7 | Swiss cheese | 171251 | slice=28 | 1 | 168124
.75 | American cheese | 2705764 | slice=21 | 1 | 171291 | cheese slice
.7 | Parmesan cheese, grated | 325036 | tbsp=7.6 | 1 | 171247 | parmigiano
.7 | Feta cheese | 173420 | oz=28 | 1 | 2259796 (protein +5.5): USDA's newer sample holds more protein | crumbled feta
.4 | Monterey jack cheese | 2705720 | slice=21 | 1 | 170844
.4 | Blue cheese | 2705705 | oz=28 | 1 | no second row (353 kcal): all of USDA's rows share one sample | gorgonzola, roquefort
.4 | Brie cheese | 2705708 | oz=28 | 1 | no second row (334 kcal): all of USDA's rows share one sample
.7 | Cream cheese | 173418 | tbsp=14.5 | 2 | 2705760
.8 | Cottage cheese, full fat | 172179 | cup=210 | 0.5 | 2346384 | creamed cottage cheese
.8 | Cottage cheese, low fat | 172182 | cup=220 | 0.5 | 328841 | 2% cottage cheese
.55 | Ricotta cheese, whole milk | 170851 | cup=246 | 0.25 | 746766
.85 | Butter | 173410 | tbsp=14 | 1 | 173411 | salted butter
.4 | Margarine, tub | 2710160 | tbsp=14 | 1 | 171039
.65 | Sour cream | 2705614 | tbsp=15 | 2 | 171257
.6 | Ice cream, vanilla | 2705630 | cup=133 | 1 | 167981
.55 | Ice cream, chocolate | 2705632 | cup=133 | 1 | no second row (216 kcal): the plain ones share one sample, and the others are light or rich
.6 | Provolone cheese | 2705733 | slice=21 | 1 | 170850

## Milk alternatives
.8 | Almond milk, unsweetened | 2705409 | cup=240 | 1 | 174832
.75 | Oat milk, unsweetened | 2257046 | cup=240 | 1 | 2705412 | oatmilk
.7 | Soy milk, unsweetened | 2705405 | cup=244 | 1 | 175215 (kcal -5): USDA's newer sample holds more soybeans | soymilk

## Meat and poultry
.98 | Chicken breast, roasted, skinless | 2705956 | breast=120 | 1 | 171477 | baked chicken breast, cooked chicken breast
.95 | Chicken breast, grilled, skinless | 171534 | breast=120 | 1 | 331960 | grilled chicken breast, cooked chicken breast
.85 | Chicken breast, raw, skinless | 171077 | breast=174 | 1 | 2646170 | uncooked chicken breast
.66 | Chicken thigh, raw, skinless | 173627 | thigh=149 | 1 | 2646171 (kcal +28, fat +3.8): the newer sample has less of the fat cut off | uncooked chicken thigh
.62 | Chicken thigh, raw, with skin | 172385 | thigh=193 | 1 | 2727567 (kcal -28, fat -3.2): the newer sample holds less fat | uncooked chicken thigh
.8 | Chicken thigh, roasted, skinless | 2706030 | thigh=65 | 2 | 172853 | baked chicken thigh, cooked chicken thigh
.6 | Chicken drumstick, roasted, with skin | 2706002 | drumstick=60 | 2 | 174497 | baked drumstick
.55 | Chicken wing, roasted, with skin | 2706057 | wing=35 | 4 | 2706060 | baked chicken wings
.6 | Ground chicken, cooked | 171117 | oz=28 | 4 | no second row (189 kcal): USDA has one sample of it cooked, and the survey takes ground turkey in its place | chicken mince
.65 | Chicken nuggets, breaded and fried | 2706092 | nugget=16 | 6 | 170725
.6 | Chicken tenders, breaded, from frozen | 2706102 | tender=40 | 3 | 171515 | chicken strips, chicken fingers
.75 | Turkey, roasted breast, skinless | 171496 | oz=28 | 4 | 2706109 | roast turkey
.75 | Ground turkey, cooked | 171506 | oz=28 | 4 | 746785 | turkey mince
.6 | Ground turkey, raw | 171505 | oz=28 | 4 | 172850 | turkey mince
.75 | Deli turkey breast, sliced | 2706215 | slice=28 | 3 | 2759001 | lunch meat, cold cuts
.75 | Ham, deli sliced | 2706206 | slice=28 | 3 | 2759002 (kcal +13): the newer sample is a black forest ham, which holds less water | lunch meat, cold cuts
.85 | Ground beef, 85% lean, cooked | 174034 | oz=28 | 4 | 2705854 | ground beef, hamburger meat, mince
.85 | Ground beef, 90% lean, cooked | 174031 | oz=28 | 4 | 171793 | hamburger patty, mince
.8 | Ground beef, 80% lean, cooked | 171797 | oz=28 | 4 | 171798 | hamburger patty, mince
.75 | Ground beef, 93% lean, raw | 173110 | oz=28 | 4 | no second row (152 kcal): USDA has one sample of it raw
.7 | Ground beef, 80% lean, raw | 174036 | oz=28 | 4 | 2514744 | uncooked mince
.75 | Sirloin steak, cooked | 169457 | oz=28 | 6 | 2705834 | beef steak, steak
.75 | Ribeye steak, cooked | 2705829 | oz=28 | 8 | 169510 | rib eye, beef steak, steak
.6 | Strip steak, cooked | 2705836 | oz=28 | 8 | 168718 | new york strip
.5 | Beef tenderloin steak, cooked | 2705841 | oz=28 | 6 | 170237 | filet mignon
.45 | Flank steak, cooked | 169435 | oz=28 | 5 | 2705827 (kcal +41, fat +4.8): the survey takes its numbers from skirt steak, which is fatter
.4 | Cube steak, cooked, made with added fat | 2705826 | oz=28 | 4 | 171815
.75 | Roast beef, cooked | 2705847 | oz=28 | 3 | 170224 | beef roast
.6 | Roast beef, deli sliced | 2706218 | slice=28 | 3 | 2759003 | lunch meat, cold cuts
.65 | Pork chop, cooked | 2705866 | chop=120 | 1 | 167840 | grilled pork chop, baked pork chop
.55 | Pork loin, roasted | 167900 | oz=28 | 4 | 2705882
.65 | Pork tenderloin, cooked | 2705877 | oz=28 | 4 | 167905 | roasted pork tenderloin
.6 | Pulled pork, cooked, no sauce | 168259 | cup=135 | 0.75 | 2705864 | carnitas
.85 | Bacon, smoked, cooked | 2705889 | slice=8 | 2 | 168321 | bacon strips
.55 | Turkey bacon, cooked | 2706135 | slice=11 | 2 | no second row (368 kcal): all rows of the plain one share one sample
.65 | Ham, roasted, 5% fat | 167871 | oz=28 | 3 | 168280 | baked ham, cooked ham
.65 | Breakfast sausage, pork, cooked | 2706191 | link=20 | 2 | 172971 (kcal +113, protein -3.4, fat +14.4): sold already cooked, and far fatter | sausage links, pork sausage patty
.65 | Hot dog, beef, no bun | 173862 | hot dog=49 | 1 | 323121 | wiener
.55 | Pepperoni | 174575 | slice=2 | 14 | 2759006
.5 | Salami | 2706195 | slice=28 | 1 | 172938
.4 | Beef jerky | 2705860 | oz=28 | 1 | no second row (410 kcal): all of USDA's rows share one sample
.4 | Lamb chop, cooked | 2705906 | oz=28 | 4 | 174375 (kcal +33, fat +4.3): the second counts all the fat on the chop, the survey a part of it
.6 | Pork, cooked, any cut | 2705862 | oz=28 | 4 | 167855 | pork, roast pork
.6 | Fried chicken, breaded, with skin | 2705949 | piece=85 | 2 | 171448 (kcal +38, carbs +2.3): fried in batter at home, and not breaded by a fast food shop | fried chicken
.65 | Rotisserie chicken, no skin | 2705937 | oz=28 | 4 | 171120 (kcal +32, fat +4.7): thigh alone, which is fatter than the breast | roast chicken
.5 | Italian sausage, cooked | 2706189 | link=75 | 1 | 174586
.5 | Pot roast, beef, cooked | 2705848 | oz=28 | 4 | 170213 (kcal +46, fat +3.8): cut from the arm, which is fatter
.4 | Pastrami | 2706183 | oz=28 | 3 | no second row (147 kcal): all rows of the regular one share one sample
.35 | Duck, roasted, no skin | 2706140 | oz=28 | 4 | 171113 (kcal -22, protein +5.7, fat -5.2): the leg of a young duck, which is leaner

## Fish and shellfish
.8 | Salmon, farmed, cooked | 175168 | oz=28 | 5 | 2706290 (kcal +31): the survey counts more water lost in cooking | baked salmon, grilled salmon, roasted salmon, salmon fillet
.7 | Salmon, farmed, raw | 175167 | oz=28 | 6 | 2684441 | uncooked salmon fillet
.4 | Smoked salmon | 2706292 | oz=28 | 2 | no second row (117 kcal): all rows of lox share one sample, and the others were dried or canned | lox
.7 | Tuna, canned in water | 173709 | can=165 | 0.5 | 334194 | canned tuna, tuna fish, tinned tuna
.55 | Tuna, canned in oil | 173708 | can=171 | 0.5 | 175157 | canned tuna, tuna fish, tinned tuna
.5 | Tuna, yellowfin, raw | 175159 | oz=28 | 4 | 2747673 | ahi tuna, sashimi, tuna steak
.6 | Tuna salad, with mayonnaise | 2706828 | cup=238 | 0.5 | 175160 (protein +5.9, carbs +6.5, fat -6.5): the older sample has a sweeter dressing with less fat
.6 | Tilapia, cooked | 175177 | fillet=87 | 1 | 2706323 | baked tilapia, grilled tilapia
.6 | Cod, cooked | 2706245 | oz=28 | 5 | 175178 | baked cod, grilled cod
.5 | Haddock, cooked | 174198 | oz=28 | 5 | no second row (90 kcal): the survey works it out from the same sample, raw
.4 | Fish, white, steamed | 2706328 | oz=28 | 4 | 171956
.3 | Herring, pickled | 175118 | oz=28 | 2 | no second row (262 kcal): all of USDA's rows share one sample
.46 | Herring, cooked | 175117 | oz=28 | 4 | 174233 (kcal +47, fat +6.2): Pacific herring is fatter
.45 | Sardines, canned in oil, drained | 175139 | can=92 | 1 | 175140 (kcal -23, protein -3.7): the second is in tomato sauce, which leaves less fat in it | tinned sardines
.45 | Fish sticks, breaded | 174195 | stick=28 | 4 | no second row (277 kcal): USDA has one sample | fish fingers
.5 | Fried fish, breaded | 2706327 | oz=28 | 4 | 169846 (carbs +5.2, fat -2.2): restaurants use more batter and less fat | battered fish
.7 | Shrimp, cooked | 171971 | oz=28 | 3 | 175180 (kcal -20): USDA's two samples hold different amounts of water | prawns, steamed shrimp, boiled shrimp
.6 | Shrimp, raw | 174210 | oz=28 | 4 | 2684443 | uncooked prawns
.45 | Shrimp, breaded and fried, restaurant | 169838 | shrimp=20 | 6 | 172037 (protein -4.9, carbs +5.7): fast food shrimp has more breading | fried shrimp, popcorn shrimp
.45 | Crab, cooked | 174205 | oz=28 | 3 | 174202 (kcal +14): king crab, a meatier kind | crab legs, crab meat
.45 | Lobster, cooked | 174209 | oz=28 | 4 | 2706349
.4 | Scallops, cooked | 2706358 | oz=28 | 3 | 167742 (kcal +24, protein +5.3): USDA's own cooked sample holds less water
.4 | Calamari, breaded and fried | 2706334 | oz=28 | 3 | 171982 (kcal -59, protein +4.1, carbs -6.3, fat -5.7): the older sample was floured, not breaded | fried squid
.35 | Squid or calamari, raw | 174223 | oz=28 | 4 | 2747671 (kcal -48, protein -6.8, carbs -2.2): the newer sample is tubes only, and was frozen in water
.45 | Catfish, cooked | 175166 | fillet=143 | 1 | 173714 (kcal -39, fat -4.3): wild catfish is leaner than farmed | baked catfish
.45 | Trout, cooked | 173718 | fillet=71 | 2 | 175155 (kcal -18): wild trout is leaner than farmed | rainbow trout, baked trout
.45 | Halibut, cooked | 174201 | oz=28 | 5 | 169812 | baked halibut
.4 | Swordfish, cooked | 173704 | oz=28 | 5 | no second row (172 kcal): USDA's only other one cooked is breaded
.4 | Mahi mahi, cooked | 171992 | oz=28 | 5 | no second row (109 kcal): USDA has one sample of it cooked | mahimahi, dolphinfish

## Grains and pasta
.92 | White rice, cooked | 2708408 | cup=158 | 1 | 168932 | steamed rice, jasmine rice, basmati rice, rice
.85 | Brown rice, cooked | 2708414 | cup=195 | 1 | 168875 | steamed rice, rice
.7 | White rice, dry | 169756 | cup=185 | 0.25 | 2512381 | uncooked rice, raw rice
.45 | Brown rice, dry | 169703 | cup=185 | 0.25 | 2512380
.7 | Quinoa, cooked | 2708400 | cup=170 | 1 | no second row (120 kcal): all rows of it cooked share one sample
.45 | Couscous, cooked | 2708441 | cup=160 | 1 | no second row (111 kcal): all rows of it cooked share one sample
.85 | Pasta, cooked | 168928 | cup=140 | 1 | no second row (158 kcal): all rows of plain cooked pasta share one sample | spaghetti, noodles, penne, macaroni
.65 | Pasta, dry | 168927 | oz=28 | 2 | 2758998 | uncooked pasta
.55 | Whole wheat pasta, cooked | 2708358 | cup=140 | 1 | 168916 | whole grain pasta
.5 | Ramen noodles, dry, chicken flavor | 171615 | package=85 | 1 | 171614 | instant noodles
.88 | Oatmeal, cooked with water | 2708381 | cup=240 | 1 | 171662 | porridge, oats
.82 | Oats, dry | 2708489 | cup=80 | 0.5 | 2346396 | rolled oats, oatmeal, porridge, uncooked oats
.45 | Flour, all-purpose | 169761 | cup=125 | 0.25 | 790018 | white flour, plain flour, wheat flour
.4 | Barley, pearled, cooked | 170285 | cup=157 | 1 | no second row (123 kcal): USDA's only other one cooked has fat added
.4 | Bulgur, cooked, no added fat | 170287 | cup=182 | 1 | no second row (83 kcal): all rows of it cooked share one sample | bulgur wheat
.45 | Grits, cooked with water, no added fat | 2708365 | cup=240 | 1 | 171655 (kcal +13, carbs +2.4): cooked with less water | corn grits, polenta

## Breakfast cereals
.55 | Instant oatmeal, maple and brown sugar, dry | 173920 | packet=43 | 1 | 173907 | porridge
.65 | Granola | 2708461 | cup=110 | 0.5 | 173892 | muesli
.65 | Cereal, corn flakes | 2708453 | cup=30 | 1 | 174648 | cornflakes, corn flakes
.5 | Cereal, oat rings | 2708448 | cup=30 | 1 | 173884

## Bread
.85 | Bread, white | 2707598 | slice=28 | 1 | 2758993 | white bread, toast, sandwich bread
.88 | Bread, whole wheat | 2707709 | slice=36 | 1 | 2758994 | wheat bread, toast, brown bread
.7 | Bread, sourdough | 2707646 | slice=31 | 1 | no second row (272 kcal): USDA has one sample of French, Vienna and sourdough bread | sour dough, toast
.6 | Bread, multigrain | 2707777 | slice=36 | 1 | 2758995 | toast, whole grain bread
.55 | Bread, rye | 2707755 | slice=32 | 1 | no second row (259 kcal): all rows of the plain one share one sample | toast
.5 | Bread, French or Vienna | 2707610 | slice=64 | 1 | no second row (272 kcal): USDA has one sample of French, Vienna and sourdough bread | baguette, ciabatta
.35 | Garlic bread | 2707626 | medium slice=79 | 1 | no second row (349 kcal): all of USDA's rows share one sample
.55 | Naan | 171845 | piece=90 | 1 | 2707613 | naan bread, flatbread
.55 | Pita bread, white | 2707616 | pita=57 | 1 | no second row (275 kcal): all rows of the white one share one sample | flatbread
.75 | Bagel, plain | 2707684 | bagel=105 | 1 | 175049
.65 | English muffin | 2707698 | muffin=58 | 1 | 175063
.65 | Flour tortilla | 2707824 | tortilla=45 | 1 | 2758996 | wrap
.65 | Corn tortilla | 2707823 | tortilla=28 | 2 | 2758997
.55 | Croissant | 2707678 | croissant=57 | 1 | no second row (406 kcal): all rows of the plain one share one sample | crescent roll
.5 | Hamburger bun, white | 172796 | bun=52 | 1 | 174094 | burger bun
.65 | Pancakes, plain | 2708304 | pancake=50 | 2 | 175009 (kcal -55, carbs -7, fat -2.4): the older recipe is thinner | hotcakes, flapjacks
.55 | Waffle, plain, frozen, toasted | 2708313 | waffle=40 | 2 | 167519 | homestyle waffle
.55 | French toast | 2708335 | slice=65 | 2 | 174998 (kcal -44, protein -2.7, carbs -7.3): the older recipe uses more egg and milk
.45 | Biscuit | 2707801 | biscuit=45 | 1 | 170339 | buttermilk biscuit
.45 | Cornbread | 2707810 | piece=60 | 1 | 2707811 (kcal -43, carbs -11.6): a mix has more flour than the home recipe

## Pulses and soy
.7 | Tofu, firm | 172448 | oz=28 | 3 | 174290 | bean curd
.45 | Tofu, soft or silken | 2707435 | cup=248 | 0.5 | 173787
.55 | Edamame, shelled, cooked | 168411 | cup=155 | 0.5 | 169283 (kcal +20, carbs +2.2): the second is of fresh green soybeans, which are riper
.4 | Tempeh | 174272 | cup=166 | 0.5 | 172467
.6 | Veggie burger patty | 2707473 | patty=100 | 1 | no second row (177 kcal): all rows without a brand share one sample | plant based burger
.6 | Hummus | 174289 | tbsp=15 | 2 | 321358 | chickpea dip
.55 | Falafel, homemade | 172455 | patty=17 | 4 | 2707408 (kcal +181, protein -5, fat +23.4): the survey's is fried in more oil
.7 | Black beans, cooked, no added fat | 173735 | cup=172 | 0.5 | 175187
.7 | Black beans, canned, drained | 2644285 | cup=180 | 0.5 | 2707363 (kcal +19, carbs +4.5): the survey takes dried beans and adds salt | tinned black beans
.65 | Chickpeas, canned, drained | 173800 | cup=160 | 0.5 | 2644288 | garbanzo beans, tinned chickpeas
.6 | Lentils, cooked, no added fat | 2707425 | cup=180 | 0.5 | no second row (115 kcal): all rows of them cooked share one sample
.55 | Kidney beans, canned, drained | 174285 | cup=180 | 0.5 | 2644289 | tinned kidney beans
.5 | Pinto beans, cooked, no added fat | 175200 | cup=171 | 0.5 | 2707375
.55 | Pinto beans, canned, drained | 174286 | cup=170 | 0.5 | 2644292
.45 | White beans, canned | 175204 | cup=262 | 0.5 | 175192
.55 | Refried beans, canned | 2707396 | cup=260 | 0.5 | 2758984
.5 | Baked beans, canned, with pork | 175185 | cup=253 | 0.5 | 173732

## Vegetables
.82 | Broccoli, cooked, no added fat | 169967 | cup=156 | 1 | 2709645 (kcal +6): boiled, the older sample took up more water than the survey counts | steamed broccoli
.72 | Broccoli, raw | 170379 | cup=90 | 1 | 747447 | broccoli florets
.8 | Carrots, raw | 170393 | carrot=61 | 1 | 2709660 | baby carrots
.6 | Carrots, cooked, no added fat | 170394 | cup=156 | 0.5 | 169984
.6 | Spinach, cooked, no added fat | 168463 | cup=180 | 0.5 | 169288 (kcal +11): frozen spinach is chopped and holds less water
.55 | Cauliflower, cooked, no added fat | 2709897 | cup=155 | 1 | 170397 (kcal -3): boiled, the older sample took up more water than the survey counts
.65 | Green beans, cooked, no added fat | 169141 | cup=125 | 1 | 2709852 (kcal +7): boiled, the older sample took up more water than the survey counts | string beans
.65 | Asparagus, cooked, no added fat | 168390 | spear=15 | 6 | 2709834
.55 | Brussels sprouts, cooked, no added fat | 169971 | cup=156 | 1 | 169973 (kcal +6): frozen sprouts hold less water
.55 | Zucchini, cooked, no added fat | 2709991 | cup=180 | 1 | 169292 (kcal -6): boiled, the older sample took up more water than the survey counts | courgette
.6 | Peas, green, cooked, no added fat | 170420 | cup=160 | 0.5 | 2709960 | garden peas
.5 | Peas, green, canned, drained | 170104 | cup=170 | 0.5 | 2709961 | tinned peas
.65 | Corn, sweet, cooked, no added fat | 168399 | cup=165 | 0.5 | 2709910 | sweetcorn, corn on the cob
.5 | Corn, sweet, canned, drained | 168397 | cup=164 | 0.5 | 2709912 | sweetcorn, tinned corn
.45 | Bell pepper, cooked, no added fat | 170428 | cup=136 | 0.5 | 170023 (kcal -10, carbs -2.8): the second was frozen, and holds more water | capsicum
.5 | Mushrooms, cooked, no added fat | 2709937 | cup=156 | 0.5 | 169252 (kcal -11): boiled, the older sample took up more water than the survey counts
.4 | Kale, cooked, no added fat | 169355 | cup=118 | 1 | 2709600
.35 | Bean sprouts, mung, raw | 2709768 | cup=90 | 0.5 | no second row (30 kcal): all of USDA's rows share one sample | beansprouts
.5 | Bean sprouts, mung, cooked | 169137 | cup=124 | 0.5 | no second row (21 kcal): USDA has one sample, and the survey mixes in soybean sprouts and fat | beansprouts
.5 | Mixed vegetables, cooked, no added fat | 2710013 | cup=182 | 0.5 | no second row (65 kcal): all rows of frozen ones share one sample, and canned ones are another mix
.82 | Potato, baked, with skin | 170093 | potato=173 | 1 | 170030 | jacket potato
.7 | Potato, boiled, no skin | 170440 | cup=156 | 1 | 2709388 | boiled potatoes
.55 | Potato, roasted, no added fat | 2709404 | cup=160 | 1 | 170030 | roasted potatoes
.5 | Potato, roasted, with oil | 2709406 | cup=165 | 1 | 2709409 | roasted potatoes
.4 | Potato, raw, with skin | 170026 | potato=213 | 1 | 2346401 | uncooked potato
.75 | Mashed potatoes, with milk and butter | 2709492 | cup=250 | 1 | 168555
.82 | French fries, fast food | 170698 | medium=117 | 1 | 169836 | fries, chips, french fry
.7 | French fries, frozen, baked | 2709460 | cup=60 | 2 | 168445 | fries, oven chips
.5 | Hash browns, with fat | 2709477 | cup=160 | 0.5 | 170036 (kcal +48, carbs +6.9): made at home, and fried until drier
.6 | Potato salad, with egg and mayonnaise | 173343 | cup=275 | 0.5 | 169269 (carbs -5): made at home, with less potato to the egg and dressing
.75 | Sweet potato, baked, no added fat | 168483 | large=180 | 1 | 169307
.4 | Onion rings, breaded and fried, fast food | 170697 | ring=11 | 8 | 169027 (kcal -55, fat -5.9): restaurants use less fat than fast food
.5 | Cabbage, cooked, no added fat | 2709889 | cup=150 | 0.5 | 169976 (kcal -9): boiled, the older sample took up more water than the survey counts
.5 | Beets, cooked, no added fat | 169146 | cup=170 | 0.5 | no second row (44 kcal): all rows of fresh ones share one sample | beetroot
.5 | Eggplant, cooked, no added fat | 2709929 | cup=95 | 1 | 169229 (kcal +8, carbs +2.4): the older sample lost water as it was boiled | aubergine
.4 | Okra, cooked, no added fat | 2709944 | cup=160 | 0.5 | 169261 (kcal -13, carbs -3.5): boiled, the older sample took up more water than the survey counts
.4 | Collards, cooked, no added fat | 2709577 | cup=130 | 1 | 170407 | collard greens
.45 | Bok choy, cooked, no added fat | 170391 | cup=170 | 1 | 2709887 (kcal +2): the survey counts no water taken up in boiling | pak choi
.4 | Turnip, cooked, no added fat | 170058 | cup=156 | 0.5 | 170060
.4 | Parsnip, cooked, no added fat | 170009 | cup=156 | 0.5 | no second row (71 kcal): USDA's only other one cooked has fat added
.35 | Leek, cooked, no added fat | 168426 | leek=124 | 0.5 | no second row (31 kcal): USDA's only other one cooked has fat added
.5 | Butternut squash, baked, no added fat | 169296 | cup=205 | 0.5 | 168474
.45 | Squash, summer, cooked, no added fat | 170488 | cup=180 | 0.5 | 168465 | yellow squash, squash
.45 | Pumpkin, canned, no added fat | 168450 | cup=245 | 0.5 | no second row (34 kcal): all rows without fat share one sample | pumpkin, pumpkin puree

## Salad vegetables
.78 | Spinach, raw | 168462 | cup=30 | 2 | 1999633 | baby spinach, raw spinach
.8 | Tomato, raw | 170457 | tomato=123 | 1 | 1999634 | tomatoes
.55 | Cherry or grape tomatoes | 321360 | tomato=10 | 8 | no second row (27 kcal): USDA has one sample, and larger tomatoes are less sweet | cherry tomatoes
.75 | Cucumber | 168409 | cup=104 | 0.5 | 2346406
.75 | Onion, raw | 170000 | onion=110 | 0.5 | 2709795 | onions, red onion, white onion
.4 | Green onion | 170005 | green onion=15 | 2 | no second row (32 kcal): USDA has one sample of the whole onion | scallion
.65 | Lettuce, iceberg | 169248 | cup=72 | 1 | 2346388
.65 | Lettuce, romaine | 169247 | cup=47 | 1 | 2346389 | cos lettuce
.45 | Mixed salad greens | 2709792 | cup=35 | 2 | 169249 (kcal -6): green leaf lettuce alone, without spinach | spring mix, mesclun
.75 | Bell pepper, red, raw | 170108 | pepper=119 | 1 | 2709801 (kcal +5): the newer sample holds less water | capsicum
.72 | Bell pepper, green, raw | 170427 | pepper=119 | 1 | 2258588 | capsicum
.4 | Jalapeno pepper, raw | 168576 | jalapeno=14 | 2 | 2747661 (kcal -5): the newer sample is without seeds
.65 | Mushrooms, white, raw | 169251 | cup=70 | 1 | 1999629 (kcal +3): 3 kcal apart, in a food that is nearly all water | button mushrooms
.65 | Celery | 169988 | stalk=40 | 2 | 2346405 | celery sticks
.6 | Kale, raw | 168421 | cup=21 | 2 | no second row (35 kcal): all of USDA's rows share one sample
.6 | Garden salad, no dressing | 2709822 | cup=73 | 2 | no second row (24 kcal): a recipe of the survey, and its other one is made of the same vegetables | side salad, green salad, salad
.45 | Coleslaw | 2709815 | cup=220 | 0.5 | 170300 (kcal +36, carbs +4.4): fast food uses a sweeter dressing
.5 | Cabbage, raw | 2709773 | cup=90 | 1 | 169975 (kcal -6): the newer sample holds a little less water | cabbage, green cabbage

## Fruit
1 | Banana | 173944 | banana=118 | 1 | 2709224 | bananas
.98 | Apple, with skin | 171688 | apple=182 | 1 | 168204 | apples
.88 | Strawberries | 167762 | cup=150 | 1 | 2346409 | strawberry
.88 | Blueberries | 2346411 | cup=148 | 1 | 171711 | blueberry
.7 | Raspberries | 167755 | cup=123 | 1 | 2346410 | raspberry
.6 | Blackberries | 173946 | cup=144 | 1 | 168982 (kcal +9): picked wild in Alaska | blackberry
.8 | Orange | 169097 | orange=131 | 1 | 169917 | oranges
.65 | Clementine or mandarin | 168195 | clementine=74 | 1 | 169105 (kcal +6): a tangerine is a little sweeter
.8 | Grapes | 174683 | cup=151 | 1 | 2346413 | red grapes, green grapes
.7 | Watermelon | 167765 | cup=152 | 1 | no second row (30 kcal): all of USDA's rows share one sample
.65 | Pineapple | 169124 | cup=165 | 1 | 2346398
.7 | Mango | 169910 | cup=165 | 1 | 2710833
.65 | Peach | 169928 | peach=150 | 1 | 325430 | peaches
.65 | Pear | 169118 | pear=178 | 1 | 2710836 | pears
.55 | Plum | 169949 | plum=66 | 1 | 2710837 (kcal +7, carbs +2.1): black plums are sweeter than the mean of all | plums
.6 | Kiwi | 168153 | kiwi=69 | 1 | 327046
.6 | Cherries | 171719 | cup=138 | 1 | 2346399
.6 | Cantaloupe | 169092 | cup=160 | 1 | no second row (34 kcal): all of USDA's rows share one sample
.55 | Grapefruit | 174673 | grapefruit=246 | 0.5 | 173033 (kcal -10, carbs -2.6): the second counts white grapefruit too
.5 | Lemon | 167746 | lemon=84 | 1 | no second row (29 kcal): USDA has one sample
.45 | Lime | 168155 | lime=67 | 1 | no second row (30 kcal): USDA has one sample
.9 | Avocado | 171705 | avocado=150 | 0.5 | 171706 | avocados
.6 | Guacamole | 2709307 | tbsp=15 | 4 | no second row (155 kcal): a recipe of the survey, and its other one is made of the same avocado
.4 | Pomegranate seeds | 169134 | cup=174 | 0.5 | no second row (83 kcal): all of USDA's rows share one sample
.6 | Raisins | 168165 | box=43 | 1 | 168164
.5 | Dates, medjool | 168191 | date=24 | 2 | 171726
.45 | Dried apricots | 173941 | apricot=7 | 5 | no second row (241 kcal): all rows of uncooked ones share one sample
.4 | Prunes, dried plums | 168162 | prune=9.5 | 4 | no second row (240 kcal): all rows of uncooked ones share one sample
.45 | Dried cranberries, sweetened | 171723 | cup=40 | 1 | no second row (308 kcal): all of USDA's rows share one sample
.5 | Applesauce, canned, unsweetened | 171695 | cup=244 | 0.5 | 2346414
.45 | Peaches, canned in juice | 169930 | cup=250 | 0.5 | 2709252
.45 | Fruit salad, fresh | 2709287 | cup=150 | 1 | no second row (59 kcal): a recipe of the survey, and its other one is made of the same fruit | mixed fruit
.4 | Papaya | 169926 | cup=145 | 1 | no second row (43 kcal): all rows of the raw fruit share one sample
.4 | Apricot | 171697 | apricot=35 | 2 | 2710815 | apricots
.4 | Figs | 173021 | medium fig=50 | 2 | no second row (74 kcal): all rows of the raw fruit share one sample | fig

## Nuts and seeds
.85 | Almonds, raw | 170567 | oz=28 | 1 | 2346393 | almond
.6 | Cashews, dry roasted | 170571 | oz=28 | 1 | 170572 | cashew nuts
.6 | Walnuts | 170187 | oz=28 | 1 | 2346394 (carbs -2.8): a nut or seed differs by harvest, and here in carbs
.5 | Pecans | 170182 | oz=28 | 1 | 2346395
.6 | Pistachios, roasted, salted, shelled | 169426 | oz=28 | 1 | 2515379
.65 | Peanuts, dry roasted, salted | 174262 | oz=28 | 1 | 174264
.4 | Hazelnuts | 170581 | oz=28 | 1 | 2515375 (carbs +9.8): a nut or seed differs by harvest, and here in carbs | filberts
.55 | Mixed nuts, roasted | 170585 | oz=28 | 1 | 2707504
.92 | Peanut butter | 172470 | tbsp=16 | 2 | 2262072 | pb
.65 | Almond butter | 168588 | tbsp=16 | 2 | 2262074
.6 | Chia seeds, dried | 170554 | tbsp=12 | 1 | 2710819
.4 | Sunflower seeds, dry roasted, salted | 169418 | oz=28 | 1 | 325524 (carbs -7): a nut or seed differs by harvest, and here in carbs
.4 | Flaxseed, ground | 2262075 | tbsp=7 | 1 | 169414 (carbs -5.5): a nut or seed differs by harvest, and here in carbs | flax seed, linseed
.45 | Pumpkin seeds, dried | 170556 | oz=28 | 1 | 2515380 (carbs +8, fat -9.1): a nut or seed differs by harvest, and here in carbs and fat | pepitas

## Oils and spreads
.85 | Olive oil | 171413 | tbsp=13.5 | 1 | 2710186 | extra virgin olive oil, evoo
.63 | Vegetable oil | 2710180 | tbsp=14 | 1 | 172370 | cooking oil
.5 | Coconut oil | 171412 | tbsp=13.6 | 1 | 330458
.4 | Canola oil | 172336 | tbsp=14 | 1 | 171042 | rapeseed oil
.4 | Avocado oil | 173573 | tbsp=14 | 1 | no second row (884 kcal): USDA has one sample
.7 | Mayonnaise | 171009 | tbsp=13.8 | 1 | 171010 (carbs +2.1): made with safflower oil too, and a little more sugar | mayo
.5 | Mayonnaise, light | 173594 | tbsp=15 | 1 | 171002 (kcal +96, fat +10.7): one brand, with more oil | mayo
.6 | Jam | 2710301 | tbsp=20 | 1 | 170645 (kcal -36): apricot jam is made with less sugar | strawberry jam, preserves
.45 | Chocolate hazelnut spread | 2710289 | tbsp=18.5 | 2 | no second row (539 kcal): all of USDA's rows share one sample | nutella

## Sauces
.6 | Salsa | 174524 | tbsp=16 | 2 | 746777
.65 | Ketchup | 168556 | tbsp=17 | 1 | 747693 (kcal +16): the newer sample is what restaurants serve, a little sweeter | catsup
.5 | Tomato pasta sauce | 171192 | cup=257 | 0.5 | 171597 | marinara
.5 | Alfredo sauce | 2705809 | cup=250 | 0.25 | no second row (150 kcal): a recipe of the survey, and USDA measured only the dry mix
.45 | Pesto | 171580 | tbsp=16 | 2 | 171579 (protein +4.8, carbs +4): the second is kept cold and has more cheese
.5 | Barbecue sauce | 2709750 | tbsp=17 | 2 | 171829 | bbq sauce
.5 | Soy sauce | 174277 | tbsp=16 | 1 | 174278 (kcal +7, protein +2.4): tamari is made without wheat | shoyu
.65 | Ranch dressing | 173592 | tbsp=15 | 2 | 2758988
.45 | Italian dressing | 2710203 | tbsp=14.7 | 2 | 171022 (kcal +52, fat +7.3): the one without salt has more oil | vinaigrette
.4 | Gravy, beef | 2707145 | cup=240 | 0.25 | 171599 (kcal -14, protein -2.7): one brand, with less beef in it | beef gravy
.35 | Sriracha | 171186 | tsp=6.5 | 1 | 171187 (kcal +15, carbs +3.5): one brand, with more sugar

## Dishes
.8 | Pizza, pepperoni, restaurant | 173295 | slice=111 | 2 | 172048 | pizza slice
.85 | Pizza, cheese, restaurant | 173292 | slice=107 | 2 | 172047 | pizza slice
.6 | Pizza, cheese, frozen, cooked | 170317 | slice=120 | 1 | 2708612 | pizza slice
.75 | Hamburger, fast food | 170694 | hamburger=97 | 1 | 170717 | burger
.75 | Cheeseburger, fast food | 170691 | cheeseburger=127 | 1 | 170320 | burger
.5 | Chicken sandwich, crispy, fast food | 170318 | sandwich=152 | 1 | 173305 | chicken burger
.45 | Chicken sandwich, grilled, fast food | 170368 | sandwich=215 | 1 | 170724 (protein -2.6): one chain's, with a little less chicken | chicken burger
.5 | Sandwich, turkey, plain, on white | 2706981 | sandwich=115 | 1 | 170706 (kcal -42, protein -2.9, carbs -4.1): a submarine has lettuce and tomato, and less turkey | turkey sandwich, turkey sub
.55 | Peanut butter and jelly sandwich | 2707554 | sandwich=112 | 1 | no second row (361 kcal): a recipe of the survey, and USDA measured none | pbj, pb and j
.5 | Grilled cheese sandwich | 2705801 | sandwich=116 | 1 | no second row (343 kcal): a recipe of the survey, and USDA measured none | toastie
.5 | Tuna salad sandwich | 2707034 | sandwich=180 | 1 | 170299 (protein +2.4): a submarine has lettuce, tomato and more bread | tuna fish sandwich
.55 | Burrito, beef and bean, with cheese | 2708537 | burrito=220 | 1 | 173278 (kcal -39, protein -4.1): fast food uses less meat
.58 | Burrito, bean and cheese | 2708548 | burrito=190 | 1 | 172039
.55 | Burrito, chicken, with beans, rice and cheese | 2708546 | burrito=220 | 1 | 170334 (kcal -30, carbs -5.6): one chain's, made another way
.5 | Burrito bowl, chicken, with beans and rice | 2708563 | bowl=315 | 1 | no second row (145 kcal): a recipe of the survey, and USDA measured none
.6 | Taco, beef, with cheese and lettuce, hard shell, fast food | 170689 | taco=69 | 2 | 2708515 (protein +6.6, carbs -4.6): the survey uses more meat and no lettuce | tacos
.45 | Taco, chicken, soft, with cheese and lettuce, fast food | 170764 | taco=98 | 2 | 2708526 (kcal +31, protein +4.2): the survey uses more meat and no lettuce | tacos
.5 | Quesadilla, cheese | 2708591 | quesadilla=120 | 1 | 169035 (kcal +52, protein +2.5, carbs -4.5, fat +6.9): restaurants use more cheese
.6 | Spaghetti with meat sauce | 2708838 | cup=250 | 1 | 167680 (carbs -2.8): the survey counts more pasta to the sauce | bolognese
.55 | Pasta with tomato sauce, no meat, restaurant | 169033 | cup=250 | 1 | 2708831 | spaghetti marinara
.75 | Mac and cheese, from a box | 169770 | cup=189 | 1 | 173342 (kcal -15, carbs -5.8): a frozen meal has more sauce | macaroni and cheese
.55 | Lasagna, with meat, restaurant | 169850 | piece=250 | 1 | 169851 | lasagne
.5 | Chili, with beans, canned | 172097 | cup=256 | 1 | 175207 | chili con carne, chili beans
.6 | Fried rice, without meat, restaurant | 167668 | cup=137 | 1.5 | 334536
.55 | General Tso chicken, restaurant | 167675 | cup=146 | 1.5 | no second row (295 kcal): all of USDA's rows share one sample
.5 | Orange chicken, restaurant | 167679 | cup=145 | 1.5 | no second row (262 kcal): all of USDA's rows share one sample
.45 | Sweet and sour chicken, restaurant | 168081 | cup=140 | 1.5 | no second row (250 kcal): all of USDA's rows share one sample
.45 | Vegetable lo mein, restaurant | 167677 | cup=136 | 1.5 | no second row (121 kcal): all of USDA's rows share one sample
.4 | Pad thai with chicken | 2708806 | cup=200 | 1 | no second row (154 kcal): a recipe of the survey, and USDA measured none
.5 | Chicken curry | 2706437 | cup=240 | 1 | no second row (107 kcal): a recipe of the survey, and USDA measured none
.55 | Sushi, California roll | 2708961 | piece=30 | 6 | no second row (94 kcal): a recipe of the survey, and USDA measured none | maki
.45 | Egg roll, restaurant | 167667 | roll=89 | 1 | 2708702 (fat +2.8): the survey counts more frying oil | spring roll
.45 | Dumplings, steamed | 2708708 | dumpling=25 | 6 | no second row (113 kcal): a recipe of the survey, and it takes USDA's only sample, frozen | potstickers, gyoza
.5 | Chicken noodle soup, canned | 171148 | cup=240 | 1 | 2709148
.45 | Tomato soup, canned | 2709759 | cup=245 | 1 | 171176
.4 | Lentil soup | 2707462 | cup=245 | 1 | 171549
.4 | Clam chowder, New England, canned | 174062 | cup=245 | 1 | 2707139 (kcal +14): the survey makes it with cream
.4 | Miso soup | 2707455 | cup=245 | 1 | no second row (24 kcal): a recipe of the survey, and USDA measured none
.5 | Ramen noodle soup | 2709152 | cup=245 | 1.5 | no second row (66 kcal): a recipe of the survey, and it takes USDA's dry noodles
.4 | Chicken broth | 174536 | cup=249 | 1 | 172888 | stock, bouillon
.4 | Meat loaf | 2706499 | slice=110 | 1 | no second row (199 kcal): a recipe of the survey, and USDA measured only plain beef in a loaf | meatloaf
.4 | Meatballs, frozen | 171638 | meatball=18.7 | 5 | no second row (286 kcal): USDA has one sample without sauce
.45 | Stew, beef | 2706592 | cup=255 | 1 | 173330 (protein -4.4): the canned one has less meat | beef stew
.45 | Vegetable soup, canned | 2710111 | cup=245 | 1 | 171559
.45 | Pho, beef noodle soup | 2707124 | cup=245 | 1.5 | no second row (77 kcal): a recipe of the survey, and USDA measured none

## Sweets and snacks
.5 | Trail mix, with chocolate | 2707577 | oz=28 | 1.5 | 167969 (protein +2.5): the older sample has more nuts and seeds
.65 | Cookies, chocolate chip | 2707909 | cookie=30 | 1 | 172808 | chocolate chip cookie
.45 | Cookie, chocolate sandwich | 172718 | cookie=12 | 3 | 172720 (fat +5.4): the second has more filling, which is mostly fat | chocolate sandwich cookie, oreo
.45 | Brownie | 172713 | brownie=50 | 1 | 174949 (kcal +61, carbs -13.7, fat +12.8): homemade has more butter
.45 | Doughnut, glazed | 172758 | medium doughnut=64 | 1 | 175062 | donut
.45 | Muffin, blueberry | 172765 | medium muffin=113 | 1 | 172768 (kcal -90, carbs -12.3, fat -5.3): homemade with low fat milk and less oil
.45 | Cake, chocolate, with icing | 2707866 | slice=115 | 1 | 174942 (kcal +54): a filled snack cake has more fat | cake, cupcake
.4 | Pie, apple | 175012 | slice=155 | 1 | 175011 (kcal -28): from a shop, with less fat | apple pie
.45 | Banana bread, made with margarine | 174906 | slice=60 | 1 | no second row (326 kcal): USDA has one sample
.65 | Dark chocolate, 70-85% cacao | 170273 | oz=28 | 1 | 170272
.6 | Milk chocolate | 167587 | bar=44 | 1 | 167984 | chocolate bar
.4 | Peanut butter cups | 168763 | piece=17 | 2 | no second row (515 kcal): USDA has one sample
.45 | Chocolate candy with a sugar shell | 2710365 | pack=48 | 1 | 168814
.35 | Gummy candy | 2710359 | oz=28 | 1 | no second row (396 kcal): all of USDA's rows share one sample | gummy bears, wine gums
.35 | Popsicle | 2710320 | ice pop=52 | 1 | 170255 | ice pop
.6 | Granola bar, hard | 167542 | bar=21 | 2 | 167543 (protein -2.4, fat +5.7): the second has almonds and more oil | cereal bar
.83 | Potato chips | 169677 | oz=28 | 1 | 170649 | crisps, chips
.55 | Tortilla chips | 167558 | oz=28 | 1 | 173143
.5 | Cheese puffs | 167949 | oz=28 | 1 | 170244
.5 | Pretzels, hard | 167555 | oz=28 | 1 | 170650
.5 | Popcorn, air-popped, no butter | 170246 | cup=8 | 3 | 167959
.45 | Popcorn, microwave, with butter | 2708227 | cup=14 | 3 | 173141
.4 | Rice cakes | 170250 | rice cake=9 | 2 | 2708162
.45 | Crackers, saltine | 2708167 | cracker=3 | 5 | 175056 | saltines, soda crackers
.45 | Cheese crackers | 174975 | oz=28 | 1 | 168005 (fat -6.6): one brand, with less fat
.4 | Graham crackers | 174957 | cracker=14 | 2 | 175083
.45 | Cheesecake | 172711 | piece=80 | 1 | 2707861 (kcal +78, carbs +9.3, fat +4): the survey's recipe has more sugar and cream cheese
.4 | Fudge, chocolate | 167987 | piece=17 | 2 | no second row (410 kcal): the survey mixes this sample with vanilla fudge
.4 | Danish pastry | 2708059 | small=56 | 1 | no second row (403 kcal): all rows without a filling share one sample | danish
.4 | Marshmallows | 167995 | marshmallow=7.2 | 4 | no second row (318 kcal): all of USDA's rows share one sample | marshmallow
.35 | Caramels | 167974 | piece=10 | 3 | no second row (382 kcal): the survey mixes this sample with chocolate ones | caramel, caramel candy
.45 | Pudding, chocolate, ready to eat | 2705694 | container=110 | 1 | no second row (142 kcal): all rows of it ready to eat share one sample | chocolate pudding, pudding

## Drinks
.98 | Coffee, black | 171890 | cup=240 | 1 | 171881 | brewed coffee
.7 | Latte, 2% milk | 2710386 | cup=240 | 1.5 | no second row (43 kcal): a recipe of the survey, and USDA measured none | cafe latte
.55 | Cappuccino, 2% milk | 2710472 | cup=240 | 1 | no second row (27 kcal): a recipe of the survey, and USDA measured none
.55 | Espresso | 2710378 | shot=30 | 2 | 174125
.5 | Iced coffee, black | 2710428 | cup=240 | 1.5 | no second row (1 kcal): a recipe of the survey, which is brewed coffee with ice | cold brew
.7 | Tea, black, unsweetened | 173227 | cup=240 | 1 | 174120 | hot tea
.6 | Tea, green, unsweetened | 171917 | cup=240 | 1 | 171911 | hot tea
.45 | Tea, herbal, unsweetened | 174156 | cup=240 | 1 | 171946 | chamomile tea, peppermint tea
.7 | Iced tea, lemon, sweetened | 171888 | cup=240 | 1.5 | 175110 (kcal -6): one brand, with less sugar | sweet tea
.75 | Water | 173647 | cup=240 | 1 | no second row (0 kcal): water is all zeros in every list | tap water, bottled water
.5 | Sparkling water | 174842 | can=355 | 1 | no second row (0 kcal): water is all zeros in every list | seltzer, club soda
.75 | Orange juice | 2709186 | cup=248 | 1 | 169098 | oj
.6 | Apple juice | 2709320 | cup=248 | 1 | 167771
.4 | Cranberry juice cocktail, sweetened | 171903 | cup=253 | 1 | 173214
.45 | Coconut water, unsweetened | 170174 | cup=240 | 1 | 2707572
.83 | Cola | 174852 | can=372 | 1 | 175093 (kcal -5): fountain cola is mixed with a little more water | soda, soft drink, coke, pepsi
.65 | Diet cola | 175099 | can=355 | 1 | 174850 | diet soda, diet coke
.55 | Lemon-lime soda | 173205 | can=368 | 1 | 173206 | soda, sprite
.55 | Sports drink | 2710771 | cup=240 | 1.5 | 2710770 (kcal +6): another brand, with more sugar | electrolyte drink
.5 | Energy drink | 2710756 | can=250 | 1 | 174108 | red bull
.5 | Lemonade | 2710570 | cup=248 | 1 | 173217 (kcal -6): made from frozen, with a little more water
.6 | Fruit smoothie, sweetened | 2705513 | cup=240 | 1 | 170775 (carbs +3.1): from a fast food shop, with less yogurt and more sugar
.45 | Milkshake, vanilla, fast food | 173226 | cup=166 | 2 | 170884 (kcal -36, fat -3.5): another recipe, with less cream | shake
.5 | Hot chocolate, with milk | 171277 | cup=248 | 1 | 171879 | hot cocoa
.7 | Beer | 168746 | can=356 | 1 | 168747 | lager
.55 | Light beer | 168749 | can=354 | 1 | 169572 | lite beer
.65 | Wine, red | 173190 | glass=147 | 1 | 174836
.64 | Wine, white | 174837 | glass=147 | 1 | 173185
.4 | Sparkling wine | 2710687 | glass=180 | 1 | no second row (75 kcal): a recipe of the survey, and USDA measured none | champagne, prosecco
.4 | Vodka, gin, rum or whiskey | 174815 | shot=42 | 1 | no second row (231 kcal): all rows of 80 proof share one sample | spirits, liquor, bourbon
.4 | Hard seltzer | 2710622 | can=355 | 1 | no second row (24 kcal): a recipe of the survey, and USDA measured none
.5 | Mocha, 2% milk, sweetened | 2710410 | cup=248 | 1.5 | 174119 | cafe mocha
.5 | Ginger ale | 174846 | can=366 | 1 | no second row (34 kcal): all of USDA's rows share one sample | soda
.5 | Root beer | 171871 | can=370 | 1 | no second row (41 kcal): all of USDA's rows share one sample | soda

## Spices, seasonings and sweeteners
.45 | Garlic, raw | 169230 | clove=3 | 1 | 1104647 (carbs -4.9): the newer sample has fewer carbs | garlic clove
.6 | Sugar, white | 169655 | tsp=4.2 | 1 | 169656 | table sugar
.5 | Brown sugar | 168833 | tsp=4.6 | 1 | no second row (380 kcal): all of USDA's rows share one sample
.7 | Honey | 169640 | tbsp=21 | 1 | no second row (304 kcal): all of USDA's rows share one sample
.6 | Maple syrup | 169661 | tbsp=20 | 2 | 170276
.5 | Mustard, yellow | 172234 | tsp=5 | 1 | 326698
.55 | Hot sauce | 2710093 | tsp=5 | 1 | 174527
.35 | Black pepper | 170931 | tsp=2.3 | 1 | no second row (251 kcal): USDA has one sample
.35 | Salt | 173468 | tsp=6 | 0.25 | no second row (0 kcal): salt is all zeros in every list | table salt
.4 | Pickles, dill | 168558 | pickle=65 | 1 | 324653
.4 | Olives, black, canned | 169094 | olive=4.4 | 8 | 169095 (kcal -35, fat -4): the largest olives hold more water
.45 | Olives, green, pickled, canned | 169096 | olive=2.7 | 10 | 332791 (kcal -15, fat -2.4): stuffed with pepper
.45 | Sauerkraut, canned | 169279 | cup=142 | 0.5 | no second row (19 kcal): USDA has one sample
.4 | Kimchi | 170392 | cup=150 | 0.5 | no second row (15 kcal): all of USDA's rows share one sample
.35 | Ginger, raw | 169231 | tsp=2 | 1 | no second row (80 kcal): USDA has one sample | ginger root, fresh ginger
.4 | Cinnamon, ground | 171320 | tsp=2.6 | 1 | no second row (247 kcal): USDA has one sample
.35 | Cocoa powder, unsweetened | 169593 | tbsp=5.4 | 1 | 169594

## Supplements
.95 | Whey protein, powder | 173180 | scoop=30 | 1 | 173167 (protein -11.4, carbs +11.7, fat +3.5): a brand with fruit sugar added | protein powder
.5 | Soy protein powder | 173181 | scoop=45 | 1 | 174813 (protein -8, carbs +15): a brand with more sugar | vegan protein powder
.7 | Protein shake, ready to drink | 2710726 | bottle=325 | 1 | 2710720 (kcal -9): another brand, with less fat | protein drink
.7 | Protein bar | 2708127 | large bar=60 | 1 | 173158 (protein +7.9, carbs -16.8, fat +5.3): one brand, with more protein and less sugar
.5 | Energy bar | 174799 | bar=68 | 1 | 173136 (kcal +40, protein +7.2, carbs -15.1, fat +4.9): another brand, with more protein and fat
`;

/** Fruit and salad are eaten raw. Fat and sugar are part of a dish, a bread or a sweet. "Not specified" is USDA's mean. */
const RAW_AS_IS = ['Salad vegetables', 'Fruit'];
const RECIPES = ['Breakfast cereals', 'Bread', 'Oils and spreads', 'Sauces', 'Dishes', 'Sweets and snacks'];
export const needNotSay = (section, word) =>
  word === 'not specified' ||
  (word === 'raw' && RAW_AS_IS.includes(section)) ||
  (['with added fat', 'sweetened'].includes(word) && RECIPES.includes(section));

/** What one of each serving can weigh, in grams from the lightest to the heaviest, and how many are eaten at once. */
export const WEIGHS = {
  apple: [110, 275, 2],
  apricot: [4, 55, 8],
  avocado: [90, 225, 1],
  bagel: [65, 160, 2],
  banana: [70, 175, 2],
  bar: [13, 100, 3],
  biscuit: [25, 70, 2],
  bottle: [195, 490, 2],
  bowl: [190, 475, 2],
  box: [25, 65, 2],
  breast: [70, 260, 2],
  brownie: [30, 75, 2],
  bun: [30, 80, 2],
  burrito: [115, 330, 2],
  can: [55, 560, 2],
  carrot: [35, 90, 2],
  cheeseburger: [75, 190, 2],
  chop: [70, 180, 2],
  clementine: [45, 110, 2],
  clove: [1.8, 5, 2],
  container: [65, 255, 2],
  cookie: [7, 45, 5],
  cracker: [1.8, 20, 8],
  croissant: [35, 85, 2],
  cup: [8, 300, 3],
  date: [14, 35, 3],
  drumstick: [35, 90, 3],
  dumpling: [15, 40, 9],
  egg: [30, 85, 3],
  'egg white': [20, 50, 5],
  'egg yolk': [10, 25, 2],
  fillet: [45, 215, 3],
  glass: [90, 270, 2],
  grapefruit: [150, 370, 1],
  'green onion': [8, 25, 4],
  hamburger: [60, 145, 2],
  'hot dog': [30, 75, 2],
  'ice pop': [30, 80, 2],
  jalapeno: [8, 22, 4],
  kiwi: [40, 105, 2],
  large: [110, 270, 2],
  'large bar': [35, 90, 2],
  leek: [75, 185, 1],
  lemon: [50, 125, 2],
  lime: [40, 100, 2],
  link: [12, 115, 3],
  marshmallow: [4, 11, 6],
  meatball: [11, 30, 8],
  medium: [70, 175, 2],
  'medium doughnut': [40, 95, 2],
  'medium fig': [30, 75, 3],
  'medium muffin': [70, 170, 2],
  'medium slice': [45, 120, 2],
  muffin: [35, 85, 2],
  nugget: [10, 25, 9],
  olive: [1.6, 7, 15],
  onion: [65, 165, 1],
  orange: [80, 195, 2],
  oz: [27, 29.5, 8],
  pack: [30, 70, 2],
  package: [50, 130, 2],
  packet: [25, 65, 2],
  pancake: [30, 75, 3],
  patty: [10, 150, 6],
  peach: [90, 225, 2],
  pear: [105, 265, 2],
  pepper: [70, 180, 2],
  pickle: [40, 100, 2],
  piece: [6, 375, 9],
  pita: [35, 85, 2],
  plum: [40, 100, 2],
  potato: [105, 320, 2],
  prune: [6, 14, 6],
  quesadilla: [70, 180, 2],
  'rice cake': [5, 14, 3],
  ring: [7, 17, 12],
  roll: [55, 135, 2],
  sandwich: [65, 325, 2],
  scoop: [18, 70, 2],
  shot: [18, 65, 3],
  shrimp: [12, 30, 9],
  slice: [1.2, 235, 21],
  small: [35, 85, 2],
  spear: [9, 25, 9],
  stalk: [25, 60, 3],
  stick: [17, 40, 6],
  taco: [40, 145, 3],
  tbsp: [4, 22, 4],
  tender: [25, 60, 5],
  thigh: [40, 290, 3],
  tomato: [6, 185, 12],
  tortilla: [17, 70, 3],
  tsp: [2, 7.5, 2],
  waffle: [25, 60, 3],
  wing: [20, 55, 6],
};

/** What is drunk, or only a pinch of, may have next to no calories in it. */
export const MAY_BE_LIGHT = ['Drinks', 'Spices, seasonings and sweeteners'];

function read(line, section) {
  const [popularity, name, id, serving, usual, second, aka = ''] = line.split(' | ');
  const [label, grams] = serving.split('=');
  const [, other, by = '', reason, kcal, none] =
    /^(?:(\d+)(?: \((.+?)\): (.+))?|no second row \((\d+) kcal\): (.+))$/.exec(second) ?? [];
  if (!other && !none) throw new Error(`${name}: the second row can not be read: ${second}`);
  return {
    section,
    popularity: Number(popularity),
    name,
    id: Number(id),
    serving: [`1 ${label}`, Number(grams)],
    usual: Number(usual),
    second: other ? Number(other) : null,
    /** How much more or less the second row has, where the two differ. */
    by: Object.fromEntries([...by.matchAll(/(\w+) ([+-][\d.]+)/g)].map(([, what, more]) => [what, Number(more)])),
    /** The energy, where there is no second row to hold it against. */
    kcal: none ? Number(kcal) : null,
    reason: reason ?? none ?? null,
    aka: aka ? aka.split(', ') : [],
  };
}

export const EVERYDAY = LINES.trim()
  .split(/\n*^## /m)
  .filter(Boolean)
  .flatMap((part) => {
    const [section, ...lines] = part.trim().split('\n');
    return lines.map((line) => read(line, section));
  });
