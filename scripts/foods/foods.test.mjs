// The food lists, from tiny files made up here in the shape of USDA's. No network, and none of USDA's rows.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { strToU8, zipSync } from 'fflate';
import { words } from '../../src/domain/food/words.ts';
import { mustBeIgnored, writeParts } from './build.mjs';
import { EVERYDAY } from './everyday.mjs';
import { plainName } from './names.mjs';
import {
  addsUp,
  barcodeOf,
  energyOf,
  householdServing,
  LONGEST_STATEMENT,
  nameOf,
  packagedList,
  readLabels,
  servingOf,
  sqlOf,
  titleCase,
} from './packaged.mjs';
import { plainFile, plainList, readPlain } from './plain.mjs';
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
  for (const file of Object.values(FILES)) assert.match(file.sha256, /^[0-9a-f]{64}$/);
});

// ---------- plain foods ----------
test('names are said as people say them', () => {
  for (const [usda, ours] of [
    ['Egg, whole, cooked, hard-boiled', 'Hard-boiled egg'],
    ['Beans, black, mature seeds, cooked, boiled, without salt', 'Black beans, cooked'],
    ['Soup, lentil', 'Lentil soup'],
    ['Cheese, cheddar', 'Cheddar cheese'],
    ['Peppers, sweet, red, raw', 'Red bell pepper, raw'],
    ['Candy, cotton', 'Cotton candy'],
    // Boiled, fresh and dried are other foods, with other calories.
    ['Peanuts, boiled', 'Peanuts, boiled'],
    ['Peanuts, NFS', 'Peanuts'],
    ['Lima beans, immature seeds, raw', 'Lima beans, fresh, raw'],
    ['Lima beans, large, mature seeds, raw', 'Lima beans, large, dry'],
    ['Lentils, raw', 'Lentils, dry'],
    ['Beans, snap, yellow, raw', 'Wax beans, raw'],
    ['Beans, yellow, mature seeds, raw', 'Yellow beans, dry'],
    ['Figs, fresh, raw', 'Figs, raw'],
    // Only beef is a steak without a word in front.
    ['Beef, steak, NFS', 'Steak'],
    ['Pork, steak, lean only eaten', 'Pork steak, lean only'],
    ['Pork, Leg sirloin tip roast, boneless, separable lean and fat, raw', 'Pork sirloin tip roast, raw'],
    ['Pork, fresh, loin, center rib (roasts), bone-in, separable lean and fat, cooked, roasted', 'Pork loin roast, roasted'],
    // Who made it says how much fat is in it.
    ['Sweet potato fries, fast food / restaurant', 'Sweet potato fries, restaurant'],
    ['Lasagna with meat, home recipe', 'Lasagna with meat, homemade'],
  ])
    assert.equal(plainName(usda), ours);
});

const row = (id, from, text, kcal, more = {}) => ({
  id,
  source: from,
  text,
  group: 'Any',
  per100: { kcal, protein: 1, carbs: 2, fat: 3 },
  servings: [['1 cup', 200]],
  usualGrams: null,
  also: [],
  ...more,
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
  const hand = (text) => ({ popularity: 0.5, source: 'survey', text, name: text, serving: null, usual: null, aka: [] });
  const foods = plainList(
    [row(1, 'survey', 'Milk chocolate', 535), row(2, 'survey', 'Chocolate milk', 76)],
    [hand('Milk chocolate'), hand('Chocolate milk')],
  );
  assert.deepEqual(foods.map(({ id }) => id).sort(), [1, 2]);
});

test('where it was made is only said when it changes the calories', () => {
  const names = (...rows) =>
    plainList(rows, [])
      .map(({ name, kcal }) => `${name} ${kcal}`)
      .sort();
  const made = (id, kcal, where) => row(id, 'survey', `Refried beans, ${where}`, kcal);
  assert.deepEqual(names(made(1, 90, 'from canned'), made(2, 177, 'from fast food / restaurant')).length, 2);
  assert.deepEqual(names(made(1, 100, 'home recipe'), made(2, 180, 'restaurant')), [
    'Refried beans, homemade 100',
    'Refried beans, restaurant 180',
  ]);
  assert.deepEqual(names(made(1, 100, 'restaurant')), ['Refried beans 100']);
  assert.deepEqual(names(made(1, 100, 'home recipe'), made(2, 104, 'restaurant')).length, 1);
});

test('of one cut of beef the trimmed one of all grades is in the list, not the prime one with its fat', () => {
  const cut = (id, kcal, how) => row(id, 'legacy', `Beef, tenderloin, ${how}, raw`, kcal);
  const [food, ...others] = plainList(
    [
      cut(1, 274, 'separable lean and fat, trimmed to 1/8" fat, prime'),
      cut(2, 155, 'separable lean and fat, trimmed to 0" fat, choice'),
      cut(3, 149, 'roast, boneless, separable lean and fat, trimmed to 0" fat, all grades'),
      cut(4, 246, 'separable lean and fat, trimmed to 1/8" fat, all grades'),
    ],
    [],
  );
  assert.deepEqual([food.name, food.kcal, others], ['Beef tenderloin, raw', 149, []]);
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

  const mine = {
    popularity: 0.9,
    source: 'survey',
    text: 'Hazelnuts',
    name: 'Hazelnuts',
    serving: 'cup',
    usual: 0.25,
    aka: ['filberts'],
  };
  const [chosen] = plainList([nuts], [mine]);
  assert.deepEqual([chosen.servings[0], chosen.usual, chosen.aka, chosen.popularity], [['1 cup', 135], 0.25, ['filberts'], 0.9]);
  assert.throws(() => plainList([nuts], [{ ...mine, text: 'Gone' }]), /no such food any more/);
  assert.throws(() => plainList([nuts], [{ ...mine, serving: 'slice' }]), /no "slice"/);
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
    assert.ok(name && !/\b(NFS|NS as to)\b/.test(name), name);
    assert.ok(kcal >= 0 && kcal <= 905, name);
    for (const value of [protein, carbs, fat]) assert.ok(value === null || (value >= 0 && value <= 100.5), name);
    assert.ok(usual > 0 && popularity > 0 && popularity <= 1, name);
    for (const [label, grams] of servings) assert.ok(label && grams > 0 && grams <= 1000, name);
  }
  const names = new Set(all.map(({ name }) => name));
  for (const { name } of EVERYDAY) assert.ok(name === null || names.has(name), name);
});

/** Numbers read from USDA's own files, not from our list: id, our name, kcal in 100 g, one serving and its grams. */
const KNOWN = [
  [171287, 'Egg, large', 143, '1 egg', 50],
  [2709224, 'Banana', 97],
  [2707513, 'Peanuts, boiled', 318],
  [2709461, 'French fries, fast food', 312, '1 medium', 145],
  [173627, 'Chicken thigh, raw', 121, '1 thigh', 149],
  [172385, 'Chicken thigh, raw, with skin', 221, '1 thigh', 193],
  [2705874, 'Pork steak', 264],
  [168371, 'Pork sirloin tip roast, raw', 113],
  [174819, 'Whiskey, 86 proof', 250, '1 jigger', 42],
];
/** The list as it was built. After a build that changes it: look at what changed, then write down the new sum. */
const BUILT = '76ccb28a9ab171c92fcd95a3e86044218a63c8939823b9d7b9db6eac0309ad05';

test('the list that ships is the one that was built, with the numbers USDA has', () => {
  const file = readFileSync(join(root, 'assets/foods/plain.json'), 'utf8');
  const { foods } = JSON.parse(file);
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

// ---------- packaged foods ----------
test('a barcode comes out in the form the server looks up', () => {
  assert.equal(barcodeOf('036000291452'), '036000291452');
  assert.equal(barcodeOf('00036000291452'), '036000291452');
  assert.equal(barcodeOf('03600029145'), '036000291452', 'the check digit was left out');
  assert.equal(barcodeOf('4006381333931'), '4006381333931');
  assert.equal(barcodeOf('96385074'), '96385074');
  for (const wrong of ['036000291453', '', 'none', '123']) assert.equal(barcodeOf(wrong), null, wrong);
});

test('names in capitals get small letters, and lose the brand, the size and what is said twice', () => {
  assert.equal(titleCase("MAC & CHEESE WITH BBQ SAUCE FOR M&M'S"), "Mac & Cheese with BBQ Sauce for M&M's");
  assert.equal(titleCase('Already written by Hand'), 'Already written by Hand');
  assert.equal(nameOf('MADE UP, ORANGE JUICE, ORANGE', 'Made Up'), 'Orange Juice');
  assert.equal(nameOf('Made Up Oat Bar 12 oz', 'Made Up'), 'Oat Bar');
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
  assert.deepEqual(servingOf({ size: '30', unit: 'g', household: '1 BAR' }), { label: '1 bar', size: 30, grams: 30 });
  assert.deepEqual(servingOf({ size: '240', unit: 'MLT', household: '1 cup' }), {
    label: '1 cup (240 ml)',
    size: 240,
    grams: null,
  });
  assert.deepEqual(servingOf({ size: '', unit: 'g', household: '' }), { label: '100 g', size: 100, grams: 100 });
});

test('energy: kcal first, kJ only without it, and 0 only when the label means it', () => {
  const said = (text, category = 'Soda') => ({ brand: '', text, category });
  assert.equal(energyOf([50, 1, 2, 999, 0, 0, 0], said('COLA')), 50);
  assert.equal(Math.round(energyOf([null, null, null, 418.4, 0, 0, 0], said('COLA'))), 100);
  assert.equal(energyOf([null, null, null, null, 1, 1, 1], said('COLA')), null);
  assert.equal(energyOf([0, null, null, null, 0, 0, 0], said('COLA')), null);
  assert.equal(energyOf([0, null, null, null, 0, 0, 0], said('DIET COLA')), 0);
  assert.equal(energyOf([0, null, null, null, 0, 40, 0], said('DIET COLA')), null);
  assert.equal(addsUp({ kcal: 150, protein: 5, carbs: 27, fat: 3 }), true);
  assert.equal(addsUp({ kcal: 60, protein: 5, carbs: 27, fat: 3 }), false);
  assert.equal(addsUp({ kcal: 60, protein: 5, carbs: null, fat: 3 }), false);
});

/** Seven labels: [fdc id, barcode, date, name, per 100: kcal, protein, carbs, fat, and what is not as usual]. */
const LABELS = [
  ['11', '00036000291452', '2019-05-01', 'OAT BAR, OAT', [400, 10, 60, 12.5]],
  ['12', '036000291452', '2026-05-01', "O'BRIEN OAT BAR", [450, 10, 60, 18]],
  ['13', '4006381333931', '2026-05-01', 'NO ENERGY BAR', [null, 10, 60, 12]],
  ['14', '96385074', '2026-05-01', 'ODD BAR', [100, 10, 60, 12]],
  ['15', '', '2026-05-01', 'ORANGE JUICE', [45, 1, 10, 0], { size: '240', unit: 'MLT', household: '1 CUP', kind: 'Juice' }],
  ['16', '5901234123457', '2026-05-01', 'FOREIGN BAR', [400, 10, 60, 12.5], { country: 'New Zealand' }],
  ['17', '012345678905', '2026-05-01', 'OAT BAR', [400, 10, 60, 12.5]],
];
const branded = () => {
  const usual = { size: '40', unit: 'g', household: '1 BAR', kind: 'Snack, Energy & Granola Bars', country: 'United States' };
  return archive({
    'food.csv': csv(
      ['fdc_id', 'description'],
      LABELS.map(([id, , , name]) => [id, name]),
    ),
    'food_nutrient.csv': csv(
      ['fdc_id', 'nutrient_id', 'amount'],
      LABELS.flatMap(([id, , , , amounts]) => amounts.map((amount, i) => [id, [1008, 1003, 1005, 1004][i], amount ?? ''])),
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
      ],
      LABELS.map(([id, code, date, , , more]) => {
        const { size, unit, household, kind, country } = { ...usual, ...more };
        return [id, 'MADE UP FOODS, INC.', 'MADE UP', code, size, unit, household, kind, date, date, country, ''];
      }).reverse(),
    ),
  });
};

test('packaged foods: the newest label of each barcode, no row without energy, and a choice of the most usual', async () => {
  const labels = await readLabels(branded());
  const foods = packagedList(labels, '2026-10-29');
  assert.deepEqual(foods.map(({ id }) => id).sort(), ['fdc:12', 'fdc:14', 'fdc:15', 'fdc:17']);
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
      ['fdc:12', 'fdc:14', 'fdc:15', 'other:1'],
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
