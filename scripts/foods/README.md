# The food lists

| File                          | What it is                                                                 |
| ----------------------------- | -------------------------------------------------------------------------- |
| `build.mjs`                   | The command. Its first lines say how to run it                             |
| `sources.mjs`                 | USDA's files, with their sizes and sums, and how they are read             |
| `everyday.mjs`                | The foods people log most, by hand. The only place a short name comes from |
| `names.mjs`                   | USDA's description, written out, and the words a name may not lose         |
| `plain.mjs`                   | The list that ships in the app, and the checks of `everyday.mjs`           |
| `plain-checks.json`           | Written by the build for the tests. Do not edit                            |
| `labels.mjs`, `packaged.mjs`  | Packaged foods for the server, from USDA's labels                          |
| `products.mjs`, `brands.json` | Well known products and brands, by hand                                    |

`assets/foods/README.md` says what is in the list that ships and how it is made.

## To add or change an everyday food

1. Add a line to `everyday.mjs`. Its first comment says what goes where.
2. Read both USDA rows. The second has to be another sample of the same food, not one made of the first or of the same thing. Say "no second row" only after looking through all three lists.
3. Run `node scripts/foods/build.mjs plain`. It stops and says what is wrong: numbers that are not what the line says, a second row that is the same sample or another food, a word the name leaves out, a serving nobody eats. A new kind of serving needs a line in `WEIGHS`.
4. Look at what changed in `plain.json`, and write its new sha256 in `foods.test.mjs`.
5. Run `node --test scripts/foods/foods.test.mjs`.
