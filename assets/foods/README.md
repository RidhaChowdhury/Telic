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
- **The same food from two parts** stays once: the survey wins from SR Legacy, and SR Legacy from Foundation Foods.
- **The same cut of meat** is in SR Legacy up to ten times, with other fat left on. The one trimmed of its fat, of all grades of cattle, is in the list. Prime and untrimmed have up to twice the calories, and prime rows are left out.
- **Words that change the calories stay in the name:** boiled, fresh or dry for beans, and restaurant, fast food or homemade when that makes a difference of more than 7%.
- **A bare name is the plain food.** The survey's "baked or broiled" fish is made with oil and its name does not say so, so what a row is made of goes into its name: "with fat", "breaded", "sweetened". This is done for one food with something added, not for a dish such as a pancake or a pizza. The bare name then stands only on a row within 7% of the middle of the other plain rows of that food, cooked the same way where there are such rows. A row is never compared with itself. A mix such as "not further specified" loses the name or is left out. A restaurant or fast food row that differs says so.
- **What is measured** is every bare name in `everyday.mjs` and every other one that USDA also has made another way. One with no plain row to compare with, or with a good reason to differ, is decided by hand in `scripts/foods/by-hand.mjs`, with the reason. The build stops otherwise, and when a decision there no longer applies. `scripts/foods/plain-compared.json`, written by the build, holds what each was compared with, so the test can walk the list without USDA's files.
- **The serving shown first** is never over 1,000 kcal, and never a whole recipe or pie crust. Where it would be a cup or a bar of over 400 kcal, something a quarter fat or more (nuts, seeds, cheese, chocolate) starts at 1 oz, and something half starch or sugar (dry grains and beans) at a quarter cup. An "ounce" that does not weigh about 28 g is not offered.
- **What is usual** is our own judgement, since USDA publishes no counts. About 300 foods were put in order by hand (`everyday.mjs`). For the others a short, plain name goes before a long one.
- **Left out:** baby food, brands, school meals, rows that only differ in how a cut was trimmed or a can was packed, and names nobody would type.
