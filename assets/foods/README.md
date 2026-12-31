# The plain foods that ship in the app

**Source:** U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, [fdc.nal.usda.gov](https://fdc.nal.usda.gov). Public domain (CC0). USDA asks to be named, so the app names it where it lists its sources.

| Part                              | Release    | What it adds                                        |
| --------------------------------- | ---------- | --------------------------------------------------- |
| FNDDS 2021-2023, the survey foods | 2024-10-31 | Foods as they are eaten, dishes, household servings |
| SR Legacy                         | 2018-04    | Raw cuts, flours, spices and other ingredients      |
| Foundation Foods                  | 2026-10-29 | The few that are in neither                         |

The sizes and sha256 of the files are in `scripts/foods/sources.mjs`. Restaurants and packaged foods are not in here: those come from the server.

## The file

`plain.json` is a list in memory, not a database. The search in `src/domain/food/search.ts` ranks a list it holds, and the whole file is under 1 MB. A database would need code to copy it out of the app, open it, and read all of it into the same list.

`columns` names what each row holds, in order:

- `id`: USDA's number. The app's key is `fdc:` and this.
- `name`, and `aka` with other words that find it
- `kcal`, `protein`, `carbs`, `fat`: for 100 g. `null` is unknown, never 0
- `servings`: `[label, grams]`, the one to show first in front. Empty when USDA has none: then it is 100 g
- `usual`: how many of the first serving are usually eaten
- `popularity`: 0 to 1, only to put foods in order

## How it is made

`node scripts/foods/build.mjs plain` downloads the files, checks them, and writes the same bytes each time. Do not edit `plain.json` by hand: `foods.test.mjs` holds its sha256. After a build that changes the list, look at what changed and write down the new one there.

- **Energy** is USDA's own kcal. It is worked out from kJ only when there is no kcal. A food without either is left out.
- **Energy has to add up:** it must be within 20 kcal or 15% of what protein, carbs, fat and alcohol give, with fibre counted for anything up to as much as starch. The few that USDA works out in another way are in `ODD_ENERGY` in `plain.mjs`, each with its kcal. Two rows of USDA contradict themselves and are left out.
- **The same food from two parts** stays once: the survey wins from SR Legacy, and SR Legacy from Foundation Foods.
- **Short names are picked by hand.** `scripts/foods/everyday.mjs` has the 441 foods people log most, by our own judgement, since USDA publishes no counts. Each line gives the name, the USDA row its numbers come from, the first serving, other words people search, and a second USDA row that is compared with the first: energy within 10%, and protein, carbs and fat within 2 g or 15%. The second row has to be another sample: not made of the first, not sharing an ingredient with it, and not another food. Where the two differ, the line says by how much and why, so a reason holds for that difference only. Where USDA has no other sample, the line says why and gives the energy.
- **Every other food keeps USDA's own description.** Only its abbreviations are written out. When USDA's list of ingredients names a fat, a coating or a sugar (syrup, a glaze and jelly too) and the description does not, that is added: "made with added fat". Where the list does not name it, the name does not either: a plain cake doughnut is only called that. No rule makes a name shorter.
- **Order:** an everyday food has a popularity of 0.3 or more, every other food 0.06 or less.
- **The serving shown first** is never over 700 kcal, and never a whole recipe or pie crust. An everyday food starts between 5 and 700 kcal, but for drinks, spices and sweeteners, and never over 400 g. `WEIGHS` in `everyday.mjs` says what one of each serving can weigh and how many are eaten at once. For the others, where it would be a cup or a bar of over 400 kcal, something a quarter fat or more starts at 1 oz, and something half starch or sugar at a quarter cup. An "ounce" that does not weigh about 28 g is not offered.
- **Checks:** the build stops when an everyday food is wrong. It also writes `scripts/foods/plain-checks.json`, with the numbers of the second rows, the alcohol and fibre of foods whose energy needs them, and the words each name must keep, so the tests need none of USDA's files.
- **Left out:** baby food, brands, school meals, rows that only differ in how a cut was trimmed or a can was packed, and names of over 100 characters.
