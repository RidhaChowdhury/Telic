// The food lists, from tiny files made up here in the shape of USDA's. No network, and none of USDA's rows.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { strToU8, zipSync } from 'fflate';
import { words } from '../../src/domain/food/words.ts';
import { mustBeIgnored, writeParts } from './build.mjs';
import { EVERYDAY, MAY_BE_LIGHT, needNotSay } from './everyday.mjs';
import { additions, kept, KEEPS, lost, saying, tidy } from './names.mjs';
import { addsUp, barcodeOf, energyOf, householdServing, isPossible, pick, readLabels, servingOf } from './labels.mjs';
import { LONGEST_STATEMENT, nameOf, packagedList, sqlOf, titleCase } from './packaged.mjs';
import {
  apart,
  checksOf,
  edible,
  handful,
  isHelping,
  isIndependent,
  labelFits,
  plainFile,
  plainList,
  readPlain,
  whyNot,
} from './plain.mjs';
import { calledBy } from './products.mjs';
import { eachRow, FILES, readCsv, source, wrongWith } from './sources.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const temp = () => mkdtempSync(join(tmpdir(), 'foods-'));
const csv = (columns, rows) =>
  [columns, ...rows].map((row) => row.map((field) => `"${String(field).replaceAll('"', '""')}"`).join(',')).join('\n') + '\n';
/** An archive as USDA packs one: every file in a folder. */
function archive(files, folder = 'made_up/') {
  const path = join(temp(), 'made-up.zip');
  writeFileSync(path, zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [folder + name, strToU8(text)]))));
  return path;
}

// ---------- reading ----------
test('a field may hold commas, quotes and line ends, and a row may come in pieces', () => {
  const text = 'id,name\r\n1,"Milk, ""whole"""\n2,"two\nlines"\n3,\n';
  const whole = [];
  assert.equal(
    eachRow(text, (row) => whole.push(row)),
    '',
  );
  assert.deepEqual(whole, [
    ['id', 'name'],
    ['1', 'Milk, "whole"'],
    ['2', 'two\nlines'],
    ['3', ''],
  ]);
  for (let cut = 1; cut < text.length; cut += 1) {
    const rows = [];
    const rest = eachRow(text.slice(0, cut), (row) => rows.push(row));
    eachRow(rest + text.slice(cut), (row) => rows.push(row));
    assert.deepEqual(rows, whole, `cut at ${cut}`);
  }
});

test('a missing column and a missing file stop the run', async () => {
  const path = archive({ 'food.csv': csv(['fdc_id'], [['1']]) });
  await assert.rejects(
    readCsv(path, 'food.csv', ['fdc_id', 'description'], () => {}),
    /no column description/,
  );
  await assert.rejects(
    readCsv(path, 'other.csv', ['fdc_id'], () => {}),
    /Could not read .*other\.csv/,
  );
});

test('only the very file that is written down is used', async () => {
  const folder = temp();
  writeFileSync(join(folder, 'a.zip'), 'abc');
  const right = { name: 'a.zip', bytes: 3, sha256: createHash('sha256').update('abc').digest('hex') };
  assert.equal(await source(folder, 'a', { a: right }), join(folder, 'a.zip'));
  assert.match(await wrongWith(join(folder, 'a.zip'), { ...right, bytes: 4 }), /3 bytes, not 4/);
  await assert.rejects(source(folder, 'a', { a: { ...right, sha256: 'f'.repeat(64) } }), /is not the file/);
  // USDA gives out one of the files in two packings. Each has its own sum, and any other is refused.
  const other = { ...right, sha256: 'f'.repeat(64), orSha256: right.sha256 };
  assert.equal(await source(folder, 'a', { a: other }), join(folder, 'a.zip'));
  await assert.rejects(source(folder, 'a', { a: { ...other, orSha256: 'e'.repeat(64) } }), /is not the file/);
  for (const { sha256, orSha256 } of Object.values(FILES))
    for (const sum of [sha256, orSha256 ?? sha256]) assert.match(sum, /^[0-9a-f]{64}$/);
});

// ---------- plain foods ----------
const row = (id, from, text, kcal, more = {}) => ({
  id,
  source: from,
  text,
  group: 'Any',
  per100: { kcal, protein: 1, carbs: 2, fat: 3 },
  servings: [['1 cup', 200]],
  usualGrams: null,
  also: [],
  madeOf: [],
  ...more,
});
/** An everyday food as everyday.mjs has it. */
const day = (id, name, more = {}) => ({
  section: 'Dishes',
  popularity: 0.5,
  name,
  id,
  serving: ['1 cup', 200],
  usual: 1,
  second: null,
  reason: 'made up',
  aka: [],
  ...more,
});
const shipped = () => JSON.parse(readFileSync(join(root, 'assets/foods/plain.json'), 'utf8')).foods;
const checks = () => JSON.parse(readFileSync(join(root, 'scripts/foods/plain-checks.json'), 'utf8'));

test('a row keeps the description USDA gave it, with nothing taken out that changes the numbers', () => {
  for (const [usda, ours] of [
    ['Potato, canned, NFS', 'Potato, canned, not further specified'],
    ['Pork, chop, NS as to fat eaten', 'Pork, chop, fat eaten not specified'],
    ["Apples, raw, with skin (Includes foods for USDA's Food Distribution Program)", 'Apples, raw, with skin'],
    ['peas,  dry , raw', 'Peas, dry, raw'],
    ['Sweet potato fries, fast food / restaurant', 'Sweet potato fries, fast food / restaurant'],
  ])
    assert.equal(tidy(usda), ours);
  const [food] = plainList([row(1, 'survey', 'Fish, pike, breaded, fried', 217)], []);
  assert.equal(food.name, 'Fish, pike, breaded, fried');
});

test('what a row is made with is said in its name, also when it is made of another row', () => {
  const made = (id, text, madeOf) => row(id, 'survey', text, 100, { madeOf });
  const names = plainList(
    [
      made(1, 'Beans, NFS', ['Beans, boiled']),
      made(2, 'Beans, boiled', ['Beans, raw', 'Oil or table fat, NFS']),
      made(3, 'Fish, shad', ['Fish, shad, raw', 'Breading or batter as ingredient in food', 'Vegetable oil, NFS']),
      made(4, 'Oatmeal, no added fat', ['Oats, dry', 'Oil or table fat, NFS', 'Sugars, granulated']),
      made(5, 'Potato, fried', ['Potatoes, raw', 'Oil or table fat, NFS']),
      made(6, 'Rice, cooked', ['Rice, raw', 'Salt, table', 'Butter oil, anhydrous']),
    ],
    [],
  ).map(({ id, name }) => [id, name]);
  assert.deepEqual(
    names.sort(([a], [b]) => a - b).map(([, name]) => name),
    [
      'Beans, not further specified, made with added fat',
      'Beans, boiled, made with added fat',
      'Fish, shad, made with added coating and fat',
      'Oatmeal, no added fat, made with added sugar',
      'Potato, fried',
      'Rice, cooked',
    ],
  );
  const loop = { text: 'A', madeOf: ['A', 'Sugars, brown'] };
  assert.deepEqual([...additions(loop, new Map([['A', loop]]))], ['sugar']);
  assert.equal(saying('Pie', new Set(['coating', 'fat', 'sugar'])), 'Pie, made with added coating, fat and sugar');
});

test('each word that changes the numbers is seen in a description, and missed in a name without it', () => {
  // The word, a description that has it, one that does not, and another way to say it if there is one.
  const said = [
    ['canned', 'Potato, canned', 'Potato, boiled'],
    ['coated', 'Fish, breaded', 'Bread, white'],
    ['fried', 'Potato, fried', 'Potato, baked'],
    ['with added fat', 'Beans, fat added', 'Beans, no added fat', 'Potato, roasted, with oil'],
    ['in oil', 'Tuna, canned in oil', 'Tuna, canned in water'],
    ['sweetened', 'Tea, sweetened', 'Tea, unsweetened'],
    ['unsweetened', 'Tea, unsweetened', 'Tea, sweetened'],
    ['dried', 'Plums, dried', 'Beans, from dried'],
    ['restaurant', 'Pizza, fast food', 'Pizza, frozen'],
    ['less fat', 'Milk, reduced fat', 'Tuna, light, canned', 'Milk, 2%'],
    ['smoked', 'Salmon, smoked', 'Salmon, raw'],
    ['pickled', 'Herring, pickled', 'Herring, raw'],
    ['raw', 'Rice, uncooked', 'Chicken, baked, from raw', 'Rice, dry'],
    ['cooked', 'Fish, broiled', 'Fish, uncooked', 'Egg, fried'],
    ['with skin', 'Chicken, meat and skin', 'Chicken, skin not eaten'],
    ['without skin', 'Chicken, skin not eaten', 'Chicken, skin eaten', 'Potato, no skin'],
    ['not specified', 'Pork, chop, NS as to fat eaten', 'Pork, chop'],
  ];
  assert.deepEqual(
    said.map(([word]) => word),
    Object.keys(KEEPS),
  );
  for (const [word, yes, no, otherwise] of said) {
    assert.ok(kept(yes).includes(word), yes);
    assert.ok(!kept(no).includes(word), no);
    assert.deepEqual(lost('Food', [word]), [word]);
    assert.deepEqual(lost(otherwise ?? yes, [word]), []);
  }
});

test('an everyday food has to say what its row says, but for what goes without saying', () => {
  const wrong =
    (name, text, section = 'Dishes') =>
    () =>
      plainList([row(1, 'survey', text, 100)], [day(1, name, { section })]);
  assert.throws(wrong('Potato', 'Potato, canned'), /Potato: leaves out: canned/);
  assert.throws(wrong('Haddock', 'Haddock, breaded, fried'), /leaves out: coated, fried/);
  assert.throws(wrong('Sardines', 'Sardines, raw', 'Fish and shellfish'), /leaves out: raw/);
  assert.doesNotThrow(wrong('Banana', 'Bananas, raw', 'Fruit'));
  assert.throws(wrong('Banana', 'Bananas, dried', 'Fruit'), /leaves out: dried/);
  assert.doesNotThrow(wrong('Hummus', 'Hummus, NFS'));
  assert.ok(needNotSay('Dishes', 'with added fat') && needNotSay('Bread', 'sweetened'));
  for (const [section, word] of [
    ['Vegetables', 'with added fat'],
    ['Drinks', 'sweetened'],
    ['Vegetables', 'raw'],
    ['Dishes', 'fried'],
    ['Dishes', 'restaurant'],
    ['Fruit', 'canned'],
  ])
    assert.ok(!needNotSay(section, word), `${section}: ${word}`);
});

test('one entry for a food: the survey wins from SR Legacy, and that from Foundation Foods', () => {
  const list = (...rows) => plainList(rows, []).map(({ id }) => id);
  const survey = row(3, 'survey', 'Figs, raw', 70);
  const legacy = row(2, 'legacy', 'Figs, raw', 74);
  const foundation = row(1, 'foundation', 'Figs, raw', 80);
  assert.deepEqual(list(foundation, legacy, survey), [3]);
  assert.deepEqual(list(foundation, legacy), [2]);
  assert.deepEqual(list(foundation), [1]);
});

test('milk chocolate and chocolate milk are two foods', () => {
  const foods = plainList([row(1, 'survey', 'Milk chocolate', 535), row(2, 'survey', 'Chocolate milk', 76)], []);
  assert.deepEqual(foods.map(({ id }) => id).sort(), [1, 2]);
});

test('of one cut of beef the trimmed one of all grades is in the list, not the prime one with its fat', () => {
  const cut = (id, how) => row(id, 'legacy', `Beef, tenderloin, ${how}, raw`, 150);
  const foods = plainList(
    [
      cut(1, 'separable lean and fat, trimmed to 1/8" fat, all grades'),
      cut(2, 'separable lean and fat, trimmed to 0" fat, choice'),
      cut(3, 'separable lean and fat, trimmed to 0" fat, all grades'),
      cut(4, 'separable lean only, trimmed to 0" fat, all grades'),
    ],
    [],
  );
  assert.deepEqual(
    foods.map(({ id }) => id),
    [3],
  );
});

test('a name longer than a phone can show is left out', () => {
  const long = (length) => plainList([row(1, 'survey', 'Stew '.repeat(30).slice(0, length - 1) + 's', 100)], []).length;
  assert.deepEqual([long(99), long(101)], [1, 0]);
});

test('a cup is offered of what is drunk by the cup, not of spirits', () => {
  const labels = (text, servings) =>
    plainList([row(1, 'survey', text, 100, { servings })], [])[0].servings.map(([label]) => label);
  assert.ok(labels('Lemonade', [['1 fl oz', 31]]).includes('1 cup'));
  for (const shot of ['1 jigger (1.5 fl oz)', '1.5 fl oz', '1 shot'])
    assert.ok(
      !labels('Gin', [
        ['1 fl oz', 27.8],
        [shot, 42],
      ]).includes('1 cup'),
      shot,
    );
});

test('energy is kcal, from kJ only without it, and what is unknown is never 0', () => {
  const foods = plainList(
    [
      row(1, 'survey', 'Figs, raw', null, { per100: { kj: 418.4, protein: 0 } }),
      row(2, 'survey', 'Dates', null, { per100: { kcal: 282, kj: 1 } }),
      row(3, 'survey', 'Plums, raw', null, { per100: { protein: 1 } }),
    ],
    [],
  );
  assert.deepEqual(foods.map(({ name, kcal }) => [name, kcal]).sort(), [
    ['Dates', 282],
    ['Figs, raw', 100],
  ]);
  const { protein, carbs, fat } = foods.find(({ id }) => id === 1);
  assert.deepEqual([protein, carbs, fat], [0, null, null]);
  const [bison] = plainList([row(4, 'foundation', 'Bison, raw', 164, { per100: { kcal: 164, carbs: -0.1 } })], []);
  assert.equal(bison.carbs, 0);
});

test('the serving in front is the one usually eaten, and a food chosen by hand must exist', () => {
  const nuts = row(1, 'survey', 'Hazelnuts', 628, {
    servings: [
      ['1 cup', 135],
      ['1 nut', 1.4],
      ['1 package', 40],
    ],
    usualGrams: 14,
  });
  const [food] = plainList([nuts], []);
  assert.deepEqual([food.servings[0], food.usual], [['1 nut', 1.4], 10]);
  assert.ok(food.servings.every(([label]) => !label.includes('package')));
  const [ounces] = plainList([row(2, 'legacy', 'Figs, raw', 70, { servings: [['3 oz', 85]] })], []);
  assert.deepEqual([ounces.servings, ounces.usual], [[['1 oz', 28.3]], 3]);

  const mine = day(1, 'Hazelnuts', { popularity: 0.9, serving: ['1 cup', 135], usual: 0.25, aka: ['filberts'] });
  const [chosen] = plainList([nuts], [mine]);
  assert.deepEqual([chosen.servings[0], chosen.usual, chosen.aka, chosen.popularity], [['1 cup', 135], 0.25, ['filberts'], 0.9]);
  assert.throws(() => plainList([nuts], [{ ...mine, id: 9 }]), /USDA has no 9 any more/);
  // Grams that are 15% from USDA's own for the same words are another serving.
  const cup = (grams) => () => plainList([nuts], [{ ...mine, serving: ['1 cup', grams] }]);
  assert.doesNotThrow(cup(155));
  assert.throws(cup(156), /1 cup does not weigh 156 g. USDA has 135/);
  const two = [nuts, row(2, 'survey', 'Filberts', 628)];
  assert.throws(() => plainList(two, [mine, day(2, 'Hazelnut', { usual: 0.25 })]), /Two everyday foods are called/);
});

test('the three kinds of file become one list, the same bytes each time', async () => {
  const ids = { survey: ['208', '203', '205', '204'], legacy: ['1008', '1003', '1005', '1004'] };
  const files = (kind, id, text) => {
    const survey = kind === 'survey';
    return archive({
      'food.csv': csv(['fdc_id', 'description', 'food_category_id'], [[id, text, '9']]),
      'food_category.csv': csv(['id', 'description'], [['9', 'Fruits']]),
      'wweia_food_category.csv': csv(['wweia_food_category', 'wweia_food_category_description'], [['9', 'Fruits']]),
      'food_nutrient.csv': csv(
        ['fdc_id', 'nutrient_id', 'amount'],
        ids[kind].map((nutrient, i) => [id, nutrient, 10 + i]),
      ),
      'food_portion.csv': csv(
        ['fdc_id', 'seq_num', 'amount', 'measure_unit_id', 'portion_description', 'modifier', 'gram_weight'],
        [[id, '1', survey ? '' : '1', '9999', survey ? '1 cup' : '', survey ? '10205' : 'cup', '150']],
      ),
      'food_attribute.csv': csv(['fdc_id', 'name', 'value', 'food_attribute_type_id'], []),
      'measure_unit.csv': csv(['id', 'name'], [['9999', 'undetermined']]),
      'input_food.csv': csv(['id', 'fdc_id', 'sr_description'], [['1', id, 'Plums, raw']]),
      'survey_fndds_food.csv': csv(['fdc_id', 'food_code', 'wweia_category_number'], [[id, '1', '9']]),
    });
  };
  const fig = {
    fdcId: 5,
    description: 'Figs, green, raw',
    foodCategory: { description: 'Fruits' },
    foodNutrients: [
      { nutrient: { id: 2047 }, amount: 61 },
      { nutrient: { id: 1003 }, amount: 0.7 },
    ],
    foodPortions: [{ amount: 1, measureUnit: { name: 'fig' }, gramWeight: 50, sequenceNumber: 1 }],
  };
  const from = {
    survey: files('survey', '3', 'Plums, raw'),
    legacy: files('legacy', '4', 'Dates, medjool'),
    foundation: archive({ 'made_up.json': JSON.stringify({ FoundationFoods: [fig] }) }, ''),
  };
  const make = async () => plainFile(plainList(await readPlain(from), []), '2000-01-01');
  const text = await make();
  assert.equal(await make(), text);
  const { foods } = JSON.parse(text);
  assert.deepEqual(
    foods.map((food) => food.slice(0, 7)).sort((a, b) => a[0] - b[0]),
    [
      [3, 'Plums, raw', 10, 11, 12, 13, [['1 cup', 150]]],
      [4, 'Dates, medjool', 10, 11, 12, 13, [['1 cup', 150]]],
      [5, 'Figs, green, raw', 61, 0.7, null, null, [['1 fig', 50]]],
    ],
  );
});

test('the list that ships is small, has each food once, and holds no number that can not be', () => {
  const path = join(root, 'assets/foods/plain.json');
  assert.ok(statSync(path).size < 2_000_000);
  const { source: from, release, columns, foods } = JSON.parse(readFileSync(path, 'utf8'));
  assert.match(from, /Department of Agriculture/);
  assert.match(release, /^\d{4}-\d\d-\d\d$/);
  const all = foods.map((food) => Object.fromEntries(columns.map((column, i) => [column, food[i]])));
  assert.ok(all.length > 4000 && all.length < 7000);
  assert.equal(new Set(all.map(({ id }) => id)).size, all.length);
  assert.equal(new Set(all.map(({ name }) => words(name).join(' '))).size, all.length);
  for (const { name, kcal, protein, carbs, fat, servings, usual, popularity } of all) {
    assert.ok(name && !/\b(NFS|NS as to)\b/.test(name) && !name.includes('  '), name);
    assert.ok(kcal >= 0 && kcal <= 905, name);
    for (const value of [protein, carbs, fat]) assert.ok(value === null || (value >= 0 && value <= 100.5), name);
    assert.ok(usual > 0 && popularity > 0 && popularity <= 1, name);
    for (const [label, grams] of servings) assert.ok(label && grams > 0 && grams <= 1000, name);
  }
});

test('two rows of a food agree within 10% in energy, and within 2 g or 15% in what is in it', () => {
  const food = { kcal: 200, protein: 20, carbs: 5, fat: 5 };
  const off = (more) => apart({ ...food, ...more }, food);
  assert.deepEqual([off({ kcal: 220 }), off({ kcal: 180 })], [[], []]);
  assert.deepEqual([off({ kcal: 221 }), off({ kcal: 179 })], [['kcal'], ['kcal']]);
  assert.deepEqual([off({ protein: 23 }), off({ protein: 17 })], [[], []]);
  assert.deepEqual([off({ protein: 23.1 }), off({ protein: 16.9 })], [['protein'], ['protein']]);
  for (const what of ['carbs', 'fat']) {
    assert.deepEqual([off({ [what]: 7 }), off({ [what]: 3 })], [[], []]);
    assert.deepEqual([off({ [what]: 7.1 }), off({ [what]: 2.9 })], [[what], [what]]);
  }
  // Tea has 1 kcal in one sample and none in the other.
  const tea = (kcal) => apart({ kcal }, { kcal: 0 });
  assert.deepEqual([tea(1), tea(1.1)], [[], ['kcal']]);
});

test('a second row says nothing when it is the first, is made of it, or is made of the same', () => {
  const pike = { id: 1, text: 'Pike, cooked', madeOf: ['Pike, raw', 'Salt, table'], kcal: 90, protein: 20, carbs: 0, fat: 1 };
  const other = {
    id: 2,
    text: 'Pike, steamed',
    madeOf: ['Pike, raw', 'Butter, salted'],
    kcal: 95,
    protein: 20,
    carbs: 0,
    fat: 1,
  };
  assert.equal(isIndependent(pike, other), true);
  assert.equal(isIndependent(pike, { ...other, id: 1 }), false);
  assert.equal(isIndependent(pike, { ...other, madeOf: ['Pike, cooked', 'Butter, salted'] }), false);
  assert.equal(isIndependent({ ...pike, madeOf: ['Pike, steamed', 'Butter, salted'] }, other), false);
  assert.equal(isIndependent(pike, { ...other, madeOf: ['Pike, raw', 'Water, tap'] }), false);
  assert.equal(isIndependent(pike, { ...other, kcal: 90 }), false, 'the same four numbers');
});

test('the build stops at an everyday food that is wrong, and says why', () => {
  const food = { id: 1, text: 'Pike', says: [], madeOf: [], kcal: 100, protein: 10, carbs: 5, fat: 5 };
  const second = { ...food, id: 2, text: 'Pike two', kcal: 105 };
  const mine = day(1, 'Pike', { second: 2, reason: null });
  assert.equal(whyNot(mine, food, second), null);
  assert.match(whyNot(mine, food, undefined), /second row 2 is gone/);
  assert.match(whyNot(mine, food, { ...second, madeOf: ['Pike'] }), /the same sample/);
  assert.match(whyNot(mine, food, { ...second, kcal: 200 }), /differs from its second row in kcal/);
  assert.equal(whyNot({ ...mine, reason: 'fatter' }, food, { ...second, kcal: 200 }), null);
  assert.match(whyNot({ ...mine, reason: 'fatter' }, food, second), /does not need its reason/);
  assert.match(whyNot({ ...mine, second: null }, food), /no second row and no reason/);
  // The first serving is 200 g of it.
  const start = (kcal, section) => whyNot(day(1, 'Pike', { section }), { ...food, kcal });
  assert.deepEqual([start(2.5), start(350)], [null, null]);
  assert.match(start(2.4), /starts with 5 kcal/);
  assert.match(start(351), /starts with 702 kcal/);
  assert.equal(start(0, 'Drinks'), null);
  assert.match(start(351, 'Drinks'), /starts with 702 kcal/);
  assert.deepEqual([isHelping(5), isHelping(4.9), isHelping(700), isHelping(701)], [true, false, true, false]);
  assert.deepEqual(MAY_BE_LIGHT, ['Drinks', 'Spices, seasonings and sweeteners']);
});

test('a spoon, an ounce and a cup weigh what they can', () => {
  for (const [label, lowest, highest] of [
    ['1 oz', 27, 29.5],
    ['1 tsp', 2, 7.5],
    ['1 tbsp', 4, 22],
    ['1 cup', 8, 300],
    ['1 pear', 0.5, 1000],
  ]) {
    assert.ok(labelFits([label, lowest]) && labelFits([label, highest]), label);
    assert.ok(!labelFits([label, lowest - 0.1]) && !labelFits([label, highest + 0.1]), label);
  }
});

test('every everyday food in the list that ships holds against its second row, and starts as one person would eat it', () => {
  const byId = new Map(shipped().map((food) => [food[0], food]));
  const { seconds, says } = checks();
  const other = new Map(seconds.map((second) => [second[0], second]));
  const said = new Map(Object.entries(says).flatMap(([all, ids]) => ids.map((id) => [id, all.split(', ')])));
  assert.ok(EVERYDAY.length >= 350);
  assert.equal(new Set(EVERYDAY.map(({ id }) => id)).size, EVERYDAY.length);
  assert.equal(EVERYDAY.filter(({ second }) => second).length, seconds.length);
  for (const mine of EVERYDAY) {
    const [id, name, kcal, protein, carbs, fat, [[label, grams]], usual, popularity] = byId.get(mine.id);
    assert.deepEqual([name, label, grams, usual, popularity], [mine.name, ...mine.serving, mine.usual, mine.popularity]);
    assert.ok(labelFits([label, grams]), name);
    const helping = (grams * usual * kcal) / 100;
    assert.ok(isHelping(helping) || (MAY_BE_LIGHT.includes(mine.section) && helping < 5), `${name}: ${helping} kcal`);
    assert.deepEqual(
      lost(name, said.get(id) ?? []).filter((word) => !needNotSay(mine.section, word)),
      [],
      name,
    );
    if (!mine.second) {
      assert.ok(mine.reason, name);
      continue;
    }
    const [, second, ...numbers] = other.get(id);
    assert.ok(second === mine.second && second !== id, name);
    const theirs = Object.fromEntries(['kcal', 'protein', 'carbs', 'fat'].map((what, i) => [what, numbers[i]]));
    const off = apart({ kcal, protein, carbs, fat }, theirs);
    assert.ok(!off.length || mine.reason, `${name}: ${off.join(', ')}`);
  }
});

test('a food nobody picked is always less usual than one that was', () => {
  const usual = ['survey', 'legacy', 'foundation'].map((from, i) => plainList([row(i, from, 'Figs', 70)], [])[0].popularity);
  assert.deepEqual(usual, [0.06, 0.03, 0.03]);
});

test('the file with the checks has the second rows, the words to keep, and the descriptions of one word', () => {
  const rows = [
    row(1, 'survey', 'Pike, canned, raw', 100),
    row(2, 'legacy', 'Pike, canned', 104, { madeOf: ['Pike'] }),
    row(3, 'survey', 'Dates', 282),
  ];
  const mine = day(1, 'Pike, canned, raw', { second: 2, reason: null });
  assert.deepEqual(checksOf(plainList(rows, [mine])), {
    seconds: [[1, 2, 104, 1, 2, 3]],
    says: { 'canned, raw': [1], canned: [2] },
    oneWord: [3],
  });
});

test('no other food has a short name, or a name without a word that USDA has', () => {
  const everyday = new Set(EVERYDAY.map(({ id }) => id));
  const { says, oneWord } = checks();
  const byId = new Map(shipped().map((food) => [food[0], food]));
  const others = [...byId.values()].filter(([id]) => !everyday.has(id));
  assert.ok(others.length > 6000);
  const short = others.filter(([, name]) => !/\s/.test(name)).map(([id]) => id);
  assert.deepEqual(
    short.filter((id) => !oneWord.includes(id)),
    [],
  );
  const words = Object.entries(says);
  assert.ok(words.length > 50 && words.flatMap(([, ids]) => ids).length > 4000);
  for (const [all, ids] of words)
    for (const id of ids) if (!everyday.has(id)) assert.deepEqual(lost(byId.get(id)[1], all.split(', ')), [], byId.get(id)[1]);
  // An everyday food comes first, whatever else fits.
  assert.ok(Math.max(...others.map((food) => food[8])) < Math.min(...EVERYDAY.map(({ popularity }) => popularity)));
});

test('the search finds an everyday food first by its name, and before any other food by its other words', async () => {
  // The app's own code leaves out the ending of a file, which only its bundler can do without.
  const hooks = registerHooks({
    resolve: (file, context, next) => next(/^\.\.?\/[^.]+$/.test(file) ? `${file}.ts` : file, context),
  });
  const { buildIndex, searchLine } = await import('../../src/domain/food/search.ts');
  hooks.deregister();
  const everyday = new Set(EVERYDAY.map(({ id }) => String(id)));
  const index = buildIndex(
    shipped().map(([id, n, , , , , [serving], q, pop, aka]) => [
      String(id),
      { n, aka, u: serving?.[0].replace(/^1 /, '') ?? 'g', g: serving?.[1] ?? 1, q, pop },
    ]),
  );
  // A comma in a typed line starts another food.
  const find = (text) => searchLine(index, text.replaceAll(',', '')).flatMap(({ results }) => results.map(({ id }) => id));
  for (const { id, name, aka } of EVERYDAY) {
    assert.equal(find(name)[0], String(id), name);
    for (const word of aka) {
      const found = find(word);
      const before = found.slice(0, found.indexOf(String(id)));
      assert.ok(found.includes(String(id)) && before.every((one) => everyday.has(one)), `${word}: ${name}`);
    }
  }
});

test('no food starts with more than anybody eats at once, or says one serving twice with other grams', () => {
  const link = (grams) => edible({ servings: [['1 link', grams]], usual: 1 }, 350);
  assert.deepEqual(link(200), { servings: [['1 link', 200]], usual: 1 });
  assert.deepEqual(link(201), {
    servings: [
      ['100 g', 100],
      ['1 link', 201],
    ],
    usual: 1,
  });
  for (const [, name, kcal, , , , servings, usual] of shipped()) {
    if (servings.length) assert.ok((servings[0][1] * usual * kcal) / 100 <= 700, name);
    assert.ok(!/\brecipe\b|\bdrops?\b|pie (crust|shell)/i.test(servings[0]?.[0] ?? ''), name);
    assert.equal(new Set(servings.map(([label]) => label)).size, servings.length, name);
  }
});

/** Numbers read from USDA's own files, not from our list: id, our name, kcal in 100 g, one serving and its grams. */
const KNOWN = [
  [171287, 'Egg, whole, raw', 143, '1 egg', 50],
  [173944, 'Banana', 89, '1 banana', 118],
  [2709224, 'Banana, raw', 97],
  [2707513, 'Peanuts, boiled', 318],
  [173627, 'Chicken thigh, raw, skinless', 121, '1 thigh', 149],
  [172385, 'Chicken thigh, raw, with skin', 221, '1 thigh', 193],
  [2705874, 'Pork, steak, lean and fat eaten', 264],
  [174819, 'Alcoholic beverage, distilled, whiskey, 86 proof', 250, '1 jigger', 42],
  [2706255, 'Fish, haddock, baked or broiled, made with added fat', 126],
  [168191, 'Dates, medjool', 277, '1 date', 24],
  [173709, 'Tuna, canned in water', 86, '1 can', 165],
  [2707387, 'Peruvian beans, from dried, made with added fat', 192],
];
/** The list as it was built. After a build that changes it: look at what changed, then write down the new sum. */
const BUILT = '8f1147953c6cc6126f4de56b08113e188140c36e06031591dcac0bc7f8131abd';

test('the list that ships is the one that was built, with the numbers USDA has', () => {
  const file = readFileSync(join(root, 'assets/foods/plain.json'), 'utf8');
  const foods = shipped();
  for (const [id, name, kcal, label, grams] of KNOWN) {
    const food = foods.find(([one]) => one === id);
    assert.deepEqual(food?.slice(0, 3), [id, name, kcal]);
    if (label) assert.deepEqual(food[6][0], [label, grams], name);
  }
  // A cup of whiskey is no serving. A drink made with it is.
  for (const [, name, , , , , servings] of foods.filter(([, said]) =>
    /\bproof\b|^(gin|rum|vodka|whiskey|brandy|liqueur)$/i.test(said),
  ))
    assert.ok(!servings.some(([label]) => label === '1 cup'), name);
  assert.equal(
    createHash('sha256').update(file).digest('hex'),
    BUILT,
    'plain.json was changed by hand, or built from other rules',
  );
});

test('something dense starts as a handful or a few spoons, not a cup or a whole bar', () => {
  const cup = (grams) => ({ servings: [['1 cup', grams]], usual: 1 });
  const first = ({ servings, usual }) => [servings[0][0], usual];
  assert.deepEqual(first(handful(cup(137), { kcal: 574, carbs: 33, fat: 46 })), ['1 oz', 1]);
  assert.deepEqual(first(handful({ servings: [['1 bar', 101]], usual: 1 }, { kcal: 598, carbs: 46, fat: 43 })), ['1 oz', 1]);
  assert.deepEqual(first(handful(cup(192), { kcal: 352, carbs: 63, fat: 1 })), ['1 cup', 0.25]);
  assert.deepEqual(first(handful(cup(100), { kcal: 400, carbs: 80, fat: 2 })), ['1 cup', 1], '400 kcal');
  assert.deepEqual(first(handful(cup(101), { kcal: 400, carbs: 80, fat: 2 })), ['1 cup', 0.25], '404 kcal');
  assert.deepEqual(first(handful(cup(30), { kcal: 380, carbs: 80, fat: 2 })), ['1 cup', 1], 'a light cereal');
  assert.deepEqual(first(handful(cup(240), { kcal: 250, carbs: 10, fat: 20 })), ['1 cup', 1], 'not dense');
  for (const [, name, kcal, , carbs, fat, servings, usual] of shipped()) {
    const [label, grams] = servings[0] ?? ['', 0];
    if (kcal >= 300 && (fat >= 25 || carbs >= 50) && /^1 (cup|bar)\b/.test(label))
      assert.ok((grams * usual * kcal) / 100 <= 400, name);
  }
});

test('an ounce that does not weigh an ounce is not offered', () => {
  const [food] = plainList(
    [
      row(1, 'survey', 'Figs, raw', 70, {
        servings: [
          ['3 oz', 117],
          ['1 fig', 50],
        ],
      }),
    ],
    [],
  );
  assert.ok(!food.servings.some(([label]) => label === '3 oz'));
});

// ---------- packaged foods ----------
test('a barcode comes out in the form the server looks up', () => {
  assert.equal(barcodeOf('036000291452'), '036000291452');
  assert.equal(barcodeOf('00036000291452'), '036000291452');
  assert.equal(barcodeOf('03600029145'), '036000291452', 'the check digit was left out');
  assert.equal(barcodeOf('4006381333931'), '4006381333931');
  assert.equal(barcodeOf('96385074'), '96385074');
  assert.equal(barcodeOf('04656700352'), '046567003528', 'it holds by chance, but nothing can be missing in front of a 0');
  assert.equal(barcodeOf('12345678905'), '012345678905', 'the 0 in front was left out');
  assert.equal(barcodeOf('72431020148'), null, 'nobody can tell which digit was left out');
  for (const wrong of ['036000291453', '', 'none', '123', '291452', '6000291452']) assert.equal(barcodeOf(wrong), null, wrong);
});

test('names in capitals get small letters, and lose the brand, the size and what is said twice', () => {
  assert.equal(titleCase("MAC & CHEESE WITH BBQ SAUCE FOR M&M'S"), "Mac & Cheese with BBQ Sauce for M&M's");
  assert.equal(titleCase('Already written by Hand'), 'Already written by Hand');
  assert.equal(nameOf('MADE UP, ORANGE JUICE, ORANGE', 'Made Up'), 'Orange Juice');
  assert.equal(nameOf('Made Up Oat Bar 12 oz', 'Made Up'), 'Oat Bar');
  assert.equal(nameOf('MAKERS Oat Bar', "Maker's"), 'Oat Bar');
  assert.equal(nameOf('Made Up Bottle, 12 fl oz', 'Made Up'), 'Made Up Bottle');
});

test('a product asked for by its brand gets its name back', () => {
  const products = [{ brand: 'MADE UP', fits: /^(?:(Lemon|Lime) Soda)$/i, name: 'Made Up, $1' }];
  assert.equal(calledBy({ brand: 'Made Up', name: 'Lemon Soda', per100: 40 }, products), 'Made Up, Lemon');
  assert.equal(calledBy({ brand: 'Made Up', name: 'Lemon Soda', per100: 0 }, products), null, 'without energy it is another one');
  assert.equal(calledBy({ brand: 'Other', name: 'Lemon Soda', per100: 40 }, products), null);
});

test('servings are in the words of the label, and in g or ml', () => {
  assert.equal(householdServing('0.25 cup | ABOUT'), 'about 1/4 cup');
  assert.equal(householdServing('1.33 ONZ'), '1 1/3 oz');
  assert.equal(householdServing('30 g'), null);
  assert.equal(householdServing('100 GRAM'), null);
  assert.equal(householdServing('Per 1 Can'), '1 can');
  assert.equal(householdServing('1 bar_x000D_'), '1 bar');
  assert.deepEqual(servingOf({ size: '30', unit: 'g', household: '1 BAR' }), {
    label: '1 bar',
    size: 30,
    grams: 30,
    fits: true,
  });
  assert.deepEqual(servingOf({ size: '240', unit: 'MLT', household: '1 cup' }), {
    label: '1 cup (240 ml)',
    size: 240,
    grams: null,
    fits: true,
  });
  assert.deepEqual(servingOf({ size: '', unit: 'g', household: '' }), {
    label: '100 g',
    size: 100,
    grams: 100,
    fits: true,
  });
});

test('a measure and a weight that can not both be right are not shown together', () => {
  // The calories fit in half a cup, so the words are right and the weight of the whole can is not.
  const sauce = servingOf({ size: '454', unit: 'g', household: '1/2 cup', kcal: 13 });
  assert.deepEqual([sauce.label, sauce.grams, sauce.fits], ['1/2 cup', null, false]);
  // 116 kcal can not be in a teaspoon. The weight is what is left to say.
  const syrup = servingOf({ size: '12', unit: 'g', household: '1 tsp', kcal: 700 });
  assert.deepEqual([syrup.label, syrup.grams], ['12 g', 12]);
});

test('a label is only used when a serving can hold what it says', () => {
  const label = { kcal: 400, protein: 10, carbs: 60, fat: 12.5, size: '40', unit: 'g', household: '1 bar' };
  assert.equal(isPossible(label), true);
  for (const [why, wrong] of [
    ['more calories than fat has', { kcal: 10_000 }],
    ['more in it than it weighs', { protein: 60, carbs: 80 }],
    [
      '1,289 kcal in two teaspoons',
      { kcal: 358, carbs: 91, protein: 0, fat: 0, size: '360', unit: 'ml', household: '2 tsp (9g)' },
    ],
    [
      'a can of beer with 4,259 kcal',
      { kcal: 1183, carbs: 119, protein: 6, fat: 0, size: '360', unit: 'ml', household: '12 OZA' },
    ],
    [
      'a glass of kombucha with 1,350',
      { kcal: 562, carbs: 131, protein: 0, fat: 0, size: '240', unit: 'ml', household: '8 fl oz' },
    ],
  ])
    assert.equal(isPossible({ ...label, ...wrong }), false, why);
  const oil = { kcal: 890, protein: 0, carbs: 0, fat: 100, size: '15', unit: 'ml', household: '1 Tbsp' };
  assert.equal(isPossible(oil), true);
  const shake = { kcal: 200, protein: 9, carbs: 20, fat: 10, size: '250', unit: 'ml', household: '1 bottle' };
  assert.equal(isPossible(shake), true);
});

test('energy: kcal first, kJ only without it, and 0 only when the label means it', () => {
  const said = (text, category = 'Soda') => ({ brand: '', text, category });
  assert.equal(energyOf([50, 1, 2, 999, 0, 0, 0], said('COLA')), 50);
  assert.equal(Math.round(energyOf([null, null, null, 418.4, 0, 0, 0], said('COLA'))), 100);
  assert.equal(energyOf([null, null, null, null, 1, 1, 1], said('COLA')), null);
  assert.equal(energyOf([0, null, null, null, 0, 0, 0], said('COLA')), null);
  assert.equal(energyOf([0, null, null, null, 0, 0, 0], said('DIET COLA')), 0);
  assert.equal(energyOf([0, null, null, null, 0, 40, 0], said('DIET COLA')), null);
  const zero = [0, null, null, null, 0, 0, 0];
  const drink = (text, ingredients, size = '360') => energyOf(zero, { ...said(text, 'Iced & Bottle Tea'), ingredients, size });
  assert.equal(drink('GREEN TEA', 'BREWED GREEN TEA, CITRIC ACID'), 0);
  assert.equal(drink('GREEN TEA', 'BREWED GREEN TEA (WATER, TEA), SUGAR, CITRIC ACID'), null);
  assert.equal(drink('GREEN TEA', 'WATER, HIGH FRUCTOSE CORN SYRUP, TEA'), null);
  assert.equal(drink('SWEETENED GREEN TEA BOTTLE', ''), null);
  assert.equal(drink('UNSWEETENED GREEN TEA BOTTLE', ''), 0);
  assert.equal(drink('CHAI TEA LATTE', 'TEA'), null);
  assert.equal(drink('ICED COFFEE', 'COFFEE, MILK, SUGAR'), null);
  assert.equal(drink('LIGHT COFFEE DRINK', 'COFFEE, CREAM'), null);
  assert.equal(drink('SPARKLING WATER', 'CARBONATED WATER, NATURAL FLAVOR'), 0);
  assert.equal(drink('ZERO SUGAR SWEET TEA', 'WATER, TEA, SUCRALOSE'), 0);
  // A pinch of spices may begin with sugar and still have less than a label has to say.
  const rub = (size) => energyOf(zero, { ...said('STEAK RUB', 'Seasoning Mixes'), ingredients: 'SUGAR, SALT', size });
  assert.deepEqual([rub('1'), rub('5')], [0, null]);
  assert.equal(addsUp({ kcal: 150, protein: 5, carbs: 27, fat: 3 }), true);
  assert.equal(addsUp({ kcal: 60, protein: 5, carbs: 27, fat: 3 }), false);
  assert.equal(addsUp({ kcal: 60, protein: 5, carbs: null, fat: 3 }), false);
});

test('energy adds up within a fifth, and never closer than 20 kcal', () => {
  const adds = (kcal, protein) => addsUp({ kcal, protein, carbs: 0, fat: 0 });
  // 100 g of protein would be 400 kcal.
  assert.deepEqual([adds(500, 100), adds(501.3, 100)], [true, false]);
  assert.deepEqual([adds(334, 100), adds(333, 100)], [true, false]);
  assert.deepEqual([adds(60, 20), adds(59.9, 20)], [true, false]);
});

test('two labels within a tenth of each other say the same', () => {
  const doubtful = (kcal) =>
    pick(
      [
        { id: 2, kcal, protein: 0, carbs: 10, fat: 0, category: 'Soda', sugary: true },
        { id: 1, kcal: 40, protein: 0, carbs: 10, fat: 0, category: 'Soda', sugary: true },
      ],
      undefined,
      { zeros: true },
    ).doubtful ?? false;
  assert.deepEqual([doubtful(43.9), doubtful(44.1)], [false, true]);
  assert.deepEqual([doubtful(36.4), doubtful(36.3)], [false, true]);
});

test('a 0 is believed where the kind of food or its ingredients explain it, and never where a serving can not be 0', () => {
  const zero = (text, category, size, ingredients, carbs = 0) =>
    energyOf([0, null, null, null, 0, carbs, 0], { brand: '', text, category, size, ingredients });
  assert.equal(zero('ENERGY DRINK', 'Energy Drinks', '473', 'CARBONATED WATER, CAFFEINE, SUCRALOSE'), 0);
  assert.equal(zero('SWEETENER', 'Sugar Substitutes', '1', 'DEXTROSE, MALTODEXTRIN, SUCRALOSE', 100), 0);
  assert.equal(zero('STEVIA BLEND', 'Sweeteners', '2', 'ERYTHRITOL, STEVIA', 100), 0);
  assert.equal(zero('COOKING SPRAY', 'Vegetable & Cooking Oils', '0.3', 'CANOLA OIL'), 0);
  assert.equal(zero('BEEF BOUILLON', 'Herbs & Spices', '4', 'SALT, MONOSODIUM GLUTAMATE'), 0);
  assert.equal(zero('LEMON JUICE', 'Fruit & Vegetable Juice', '5', 'LEMON JUICE FROM CONCENTRATE'), 0);
  assert.equal(zero('LEMON JUICE', 'Fruit & Vegetable Juice', '240', 'LEMON JUICE'), null);
  assert.equal(zero('ENERGY DRINK', 'Energy Drinks', '473', 'CARBONATED WATER, SUGAR, SUCRALOSE'), null);
  assert.equal(zero('PUNCH', 'Soda', '360', 'WATER, APPLE JUICE, SUCRALOSE'), 0);
  assert.equal(zero('PUNCH', 'Soda', '360', 'WATER, APPLE JUICE'), null);
  assert.equal(zero('SHAKE', 'Energy Drinks', '330', 'WATER, MILK PROTEIN, SUCRALOSE'), null);
  assert.equal(zero('SWEETENER', 'Sugar Substitutes', '10', 'SUGAR, STEVIA', 100), null);
});

test('a 0 is not believed where one serving has more than 5 kcal in it, or where fat is in the list', () => {
  const paprika = { brand: '', text: 'PAPRIKA', category: 'Herbs & Spices', size: '30', ingredients: 'PAPRIKA' };
  assert.equal(energyOf([0, null, null, null, 4, 16, 4], paprika), null);
  const shake = { brand: '', text: 'SHAKE', category: 'Energy Drinks', size: '330' };
  for (const fat of ['CANOLA OIL', 'ANIMAL FAT'])
    assert.equal(energyOf([0, null, null, null, 0, 0, 0], { ...shake, ingredients: `WATER, ${fat}, SUCRALOSE` }), null, fat);
});

test('energy far below what is in it is a slip, unless fibre or sugar alcohols say otherwise', () => {
  const chew = { kcal: 41, protein: 0, carbs: 83, fat: 9, size: '29', unit: 'g', household: '6 pieces' };
  assert.equal(isPossible(chew), false);
  assert.equal(isPossible({ ...chew, kcal: 250 }), true);
  assert.equal(isPossible({ ...chew, fat: 0, fibre: 70 }), true);
  assert.equal(isPossible({ ...chew, fat: 0, alcohols: 80 }), true);
  assert.equal(isPossible({ ...chew, fat: 0, ingredients: 'ERYTHRITOL' }), true);
});

test('one odd label beside zeros that nobody meant is not confirmed, and sugar speaks for the older one', () => {
  const label = (id, kcal, sugary = true) => ({ id, kcal, protein: 0, carbs: kcal / 4, fat: 0, category: 'Soda', sugary });
  const chosen = (...labels) => pick(labels, undefined, { zeros: true });
  assert.deepEqual([chosen(label(2, 19), label(1, 40)).id, chosen(label(2, 19), label(1, 40)).doubtful], [1, true]);
  assert.equal(chosen(label(3, 48), label(2, 92), label(1, 92)).id, 3, 'a drink with sugar can have 48');
  assert.equal(chosen(label(2, 3, false), label(1, 83)).id, 2, 'sweet without sugar');
  assert.equal(chosen(label(2, 40), label(1, 41)).doubtful, undefined, 'said twice');
  assert.equal(chosen(label(2, 24)).doubtful, true);
  assert.equal(pick([label(2, 19), label(1, 40)]).id, 2, 'without zeros it is a new recipe');
});

test('the newest label of a barcode is used, unless an older one shows that its numbers are wrong', () => {
  const label = (id, kcal, protein, carbs, fat, more) => ({ id, kcal, protein, carbs, fat, category: 'Ketchup', ...more });
  const usual = () => 100;
  const chosen = (...labels) => pick(labels, usual).id;
  assert.equal(chosen(label(2, 90, 1, 21, 0), label(1, 118, 1, 28, 0)), 2, 'a new recipe');
  assert.equal(chosen(label(2, 12, 0.1, 2.5, 0.2), label(1, 316, 2.6, 65.8, 4)), 1, 'the numbers of a spoon as those of 100 g');
  assert.equal(chosen(label(2, 316, 2.6, 65.8, 4), label(1, 12, 0.1, 2.5, 0.2)), 2, 'it is the older one that is wrong');
  assert.equal(chosen(label(2, 1, 0, 0.3, 0), label(1, 41, 0, 11, 0)), 2, 'a diet drink');
  assert.equal(chosen(label(3, 60, 0, 15, 0), label(2, 60, 0, 15, 0), label(1, 118, 0, 29, 0)), 3, 'said twice');
  assert.equal(chosen(label(2, 2, 13, 75, 1), label(1, 357, 13, 75, 1)), 1, 'its calories are not what is in it');
  assert.equal(chosen(label(2, 0, 0, 0, 0), label(1, 40, 0, 10, 0)), 1, 'nobody filled it in');
  assert.equal(chosen(label(2, 0, 0, 0, 0, { saysNothing: true }), label(1, 40, 0, 10, 0)), 2, 'it is diet now');
  // Another recipe is not another weight.
  assert.equal(chosen(label(2, 40, 0, 10, 0), label(1, 100, 5, 5, 7)), 2);
});

/** Labels: [fdc id, barcode, date, name, per 100: kcal, protein, carbs, fat, and what is not as usual]. */
const LABELS = [
  ['11', '00036000291452', '2019-05-01', 'OAT BAR, OAT', [400, 10, 60, 12.5]],
  ['12', '036000291452', '2026-05-01', "O'BRIEN OAT BAR", [450, 10, 60, 18]],
  ['13', '4006381333931', '2026-05-01', 'NO ENERGY BAR', [null, 10, 60, 12]],
  ['14', '96385074', '2026-05-01', 'ODD BAR', [250, 10, 60, 12]],
  ['15', '', '2026-05-01', 'ORANGE JUICE', [45, 1, 10, 0], { size: '240', unit: 'MLT', household: '1 CUP', kind: 'Juice' }],
  ['16', '5901234123457', '2026-05-01', 'FOREIGN BAR', [400, 10, 60, 12.5], { country: 'New Zealand' }],
  ['17', '012345678905', '2026-05-01', 'OAT BAR', [400, 10, 60, 12.5]],
  // The market has two names. This label is the newest of its barcode, and must not be passed over.
  ['18', '012345678905', '2026-06-01', 'NUT BAR', [410, 10, 60, 13], { country: 'US' }],
  // Read from a web shop, and not what the maker says.
  ['19', '012345678905', '2026-07-01', 'SHOP BAR', [300, 10, 60, 2], { source: 'Euromonitor' }],
  // Peas with 10,000 kcal in 100 g, and an older label that has them right.
  ['20', '10037100421647', '2026-05-01', 'PEAS', [10_000, 600, 1800, 0], { size: '62', household: '1/2 cup' }],
  ['21', '10037100421647', '2021-05-01', 'PEAS', [50, 5, 9, 0], { size: '62', household: '1/2 cup' }],
  ['22', '073510002512', '2026-05-01', 'IMPOSSIBLE BAR', [5000, 10, 60, 12]],
  ['23', '036800376953', '2026-05-01', 'SWEETENED TEA', [0, 0, 0, 0], { kind: 'Iced & Bottle Tea', ingredients: 'WATER, SUGAR' }],
  ['24', '', '2026-05-01', 'DISCONTINUED_OAT BAR', [400, 10, 60, 12.5]],
  ['25', '', '2026-05-01', 'DISCO  MADE UP OAT BAR', [400, 10, 60, 12.5]],
];
const branded = (labels = LABELS) => {
  const usual = {
    size: '40',
    unit: 'g',
    household: '1 BAR',
    kind: 'Snack, Energy & Granola Bars',
    country: 'United States',
    source: 'LI',
    ingredients: 'OATS',
  };
  return archive({
    'food.csv': csv(
      ['fdc_id', 'description'],
      labels.map(([id, , , name]) => [id, name]),
    ),
    'food_nutrient.csv': csv(
      ['fdc_id', 'nutrient_id', 'amount'],
      labels.flatMap(([id, , , , amounts]) => amounts.map((amount, i) => [id, [1008, 1003, 1005, 1004][i], amount ?? ''])),
    ),
    'branded_food.csv': csv(
      [
        'fdc_id',
        'brand_owner',
        'brand_name',
        'gtin_upc',
        'serving_size',
        'serving_size_unit',
        'household_serving_fulltext',
        'branded_food_category',
        'modified_date',
        'available_date',
        'market_country',
        'discontinued_date',
        'data_source',
        'ingredients',
      ],
      labels
        .map(([id, code, date, , , more]) => {
          const { size, unit, household, kind, country, source: from, ingredients } = { ...usual, ...more };
          return [
            id,
            'MADE UP FOODS, INC.',
            'MADE UP',
            code,
            size,
            unit,
            household,
            kind,
            date,
            date,
            country,
            '',
            from,
            ingredients,
          ];
        })
        .reverse(),
    ),
  });
};

test('packaged foods: the newest label of each barcode, no row without energy, and a choice of the most usual', async () => {
  const labels = await readLabels(branded());
  const foods = packagedList(labels, '2026-10-29');
  assert.deepEqual(foods.map(({ id }) => id).sort(), ['fdc:12', 'fdc:14', 'fdc:15', 'fdc:18', 'fdc:21']);
  const [bar, odd, juice] = ['fdc:12', 'fdc:14', 'fdc:15'].map((id) => foods.find((food) => food.id === id));
  assert.deepEqual(
    [bar.name, bar.serving, bar.grams, bar.kcal, bar.protein, bar.confirmed],
    ["O'Brien Oat Bar", '1 bar', 40, 180, 4, 1],
  );
  assert.equal(odd.confirmed, 0, 'its energy is not what is in it');
  assert.deepEqual([juice.serving, juice.grams, juice.kcal, juice.barcode], ['1 cup (240 ml)', null, 108, null]);
  assert.deepEqual(
    packagedList(labels, '2026-10-29', 2).map(({ id }) => id),
    foods.slice(0, 2).map(({ id }) => id),
  );
});

test('zeros that nobody meant put the labels of a barcode in doubt, and a doubtful one is not confirmed', async () => {
  const soda = { kind: 'Soda', ingredients: 'WATER, SUGAR' };
  const label = (id, date, kcal) => [id, '036000291452', date, 'MADE UP SODA', [kcal, 0, kcal / 4, 0], soda];
  const now = [label('31', '2026-05-01', 19), label('32', '2021-05-01', 40)];
  const chosen = async (labels) => {
    const [food] = packagedList(await readLabels(branded(labels)), '2026-10-29');
    return [food.id, food.confirmed];
  };
  assert.deepEqual(await chosen(now), ['fdc:31', 1], 'without zeros the newest is used');
  assert.deepEqual(await chosen([...now, label('33', '2020-05-01', 0)]), ['fdc:32', 0]);
});

test('the SQL goes into the real table, can be run again, and leaves the foods of others alone', async () => {
  const foods = packagedList(await readLabels(branded()), '2026-10-29');
  const folder = temp();
  writeFileSync(join(folder, 'foods-009.sql'), 'of an earlier run');
  const names = writeParts(folder, foods, '2026-10-29');
  assert.deepEqual(names, ['foods-001.sql', 'foods-002-old.sql']);
  assert.deepEqual(readdirSync(folder).sort(), names);

  const db = new Database(':memory:');
  db.exec(readFileSync(join(root, 'server/migrations/0005_foods.sql'), 'utf8'));
  const add = db.prepare(
    "INSERT INTO foods (id,source,kind,name,barcode,serving_label,kcal,confirmed,popularity,checked_at) VALUES (?,?,'brand',?,?,'1 bar',1,1,1,?)",
  );
  add.run('fdc:1', 'usda', 'Of an older release', null, '2020-01-01');
  add.run('other:1', 'maker', 'From the maker', '012345678905', '2020-01-01');
  for (const time of ['first', 'second']) {
    for (const name of names) db.exec(readFileSync(join(folder, name), 'utf8'));
    assert.deepEqual(
      db.prepare('SELECT id FROM foods ORDER BY id').pluck().all(),
      ['fdc:12', 'fdc:14', 'fdc:15', 'fdc:21', 'other:1'],
      time,
    );
  }
  assert.equal(db.prepare("SELECT id FROM foods WHERE barcode = '036000291452'").pluck().get(), 'fdc:12');
});

test('no statement is longer than D1 takes, and the parts never go where git would see them', () => {
  const food = {
    id: 'fdc:1',
    name: 'Oat bar',
    brand: 'Made Up',
    aka: null,
    barcode: null,
    serving: '1 bar',
    grams: 40,
    kcal: 1,
    protein: null,
    carbs: null,
    fat: null,
    confirmed: 0,
    popularity: 0.1,
  };
  assert.match(sqlOf([food], '2026-10-29'), /NULL,NULL,NULL,0,0\.1,'2026-10-29'\)/);
  assert.throws(() => sqlOf([{ ...food, name: 'x'.repeat(LONGEST_STATEMENT) }], '2026-10-29'), /over what D1 takes/);
  assert.throws(() => mustBeIgnored(join(root, 'assets/foods')), /git does not ignore/);
  mustBeIgnored(join(root, 'dist/foods'));
  mustBeIgnored(temp());
});
