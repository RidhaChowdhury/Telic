import { join } from 'node:path';

import { emptyD1 } from '../../../../../tests/acceptance/data/d1';
import type { D1Database } from '../../../d1';
import { formsOf, inList, inOpenFoodFacts, upcaOf } from '../barcode';
import { searchList, wordQuery } from '../search';
import { lookUpBarcode, searchFoods } from '../../../routes/food';

/** The real tables and word index, with made-up foods. */
const list = () => {
  const db = emptyD1();
  const add = (id: string, name: string, brand: string | null = null, more: { kcal?: number; popularity?: number } = {}) =>
    db.rows(
      `INSERT INTO foods (id, source, kind, name, brand, barcode, serving_label, kcal, confirmed, popularity, checked_at)
       VALUES (?, 'usda', 'brand', ?, ?, NULL, '1 cup', ?, 1, ?, '2026-12-01')`,
      ...[id, name, brand, more.kcal ?? 100, more.popularity ?? 0],
    );
  return { db, add };
};
const names = async (db: unknown, typed: string, limit = 25) =>
  (await searchList(db as D1Database, typed, limit)).map((item) => item.name);

describe('what is typed, as a question to the word index', () => {
  it.each([
    ['chick brea', '"chick"* AND "brea"*'],
    ['diet c', '"diet"* AND "c"*'],
    ["Joe's O'Brien", '"Joe"* AND "O" AND "Brien"*'],
    ['m&m', '"m" AND "m"*'],
    ['"peanut" OR NEAR(x*', '"peanut"* AND "OR"* AND "NEAR"* AND "x"*'],
    ['crème 🥐', '"crème"*'],
  ])('%s', (typed, query) => {
    expect(wordQuery(typed)).toBe(query);
  });

  it.each(['""', '**', '%_', '🥚🥚', '- ^ : ( )', '  ', '\u0301\u0301'])('%j holds nothing to look for', (typed) => {
    expect(wordQuery(typed)).toBeNull();
  });

  it('takes the first 8 words', () => {
    expect(wordQuery('a1 a2 a3 a4 a5 a6 a7 a8 a9')?.split(' AND ')).toHaveLength(8);
  });
});

describe('search in the packaged list', () => {
  it.each(['"', "'", '*', 'tomato"', '"tomato', 'tomato*', 'name:tomato', 'a AND', 'NOT tomato', '(', 'x'.repeat(500)])(
    '%s is words and never a question of its own',
    async (typed) => {
      const { db, add } = list();
      add('fdc:1', 'Tomato soup');
      await expect(names(db, typed)).resolves.toEqual(expect.any(Array));
    },
  );

  it("finds a brand written with an 's, typed with and without it", async () => {
    const { db, add } = list();
    add('fdc:1', 'Granola', "Joe's");
    for (const typed of ["joe's granola", 'joes granola', 'joe gran']) expect(await names(db, typed)).toEqual(['Granola']);
  });

  it('puts the food everyone logs before the others, and holds no more than asked', async () => {
    const { db, add } = list();
    add('fdc:1', 'Oat bar', null, { popularity: 0 });
    add('fdc:2', 'Oat bar', null, { popularity: 0.9 });
    expect((await searchList(db as unknown as D1Database, 'oat', 1)).map((item) => item.key)).toEqual(['fdc:2']);
  });

  it('leaves out a row the phone would refuse, and keeps the rest', async () => {
    const { db, add } = list();
    add('fdc:1', 'Oat bar', null, { kcal: -5 });
    add('fdc:2', 'Oat cake');
    expect(await names(db, 'oat')).toEqual(['Oat cake']);
  });
});

describe('words still being typed, or typed wrong', () => {
  const many = () => {
    const { db, add } = list();
    const foods = [
      'Diet Coke',
      'Chocolate Quark',
      'Vegetable Quark',
      "McDonald's Fries",
      'Canned Beans',
      'Chicken Breast',
      'Protein Bar',
      'Frozen Pizza',
      'Crème Fraîche',
      'Car Oil',
    ];
    foods.forEach((name, i) => add(`fdc:${i}`, name));
    return db;
  };

  it.each([
    ['diet c', 'Diet Coke'],
    ['frozen p', 'Frozen Pizza'],
  ])('%s still shows the food at the first letter of its second word', async (typed, name) => {
    expect(await names(many(), typed)).toEqual([name]);
  });

  // The index keeps stems, which are shorter than these starts of words.
  it.each([
    ['chocola quark', 'Chocolate Quark'],
    ['chocolat quarks', 'Chocolate Quark'],
    ['quark vegetab', 'Vegetable Quark'],
    ['quark vegetabl', 'Vegetable Quark'],
    ['mcdonalds frie', "McDonald's Fries"],
    ['canne', 'Canned Beans'],
    ['creme frai', 'Crème Fraîche'],
  ])('%s finds %s', async (typed, name) => {
    expect(await names(many(), typed)).toEqual([name]);
  });

  it.each([
    ['chiken', 'Chicken Breast'],
    ['protien bar', 'Protein Bar'],
    ['chiken brest', 'Chicken Breast'],
    ['chocolste quark', 'Chocolate Quark'],
    ['piza', 'Frozen Pizza'],
  ])('%s, one slip, finds %s', async (typed, name) => {
    expect(await names(many(), typed)).toEqual([name]);
  });

  it.each(['carton', 'quark kumquat', 'chxkxn', 'oil cax', 'x'.repeat(80)])('%s finds no other food', async (typed) => {
    expect(await names(many(), typed)).toEqual([]);
  });

  it('puts the word itself before a word that only starts with it', async () => {
    const { db, add } = list();
    add('fdc:b1', 'Oatly Zorb');
    add('fdc:b2', 'Oat Zorb');
    expect(await names(db, 'oat zorb')).toEqual(['Oat Zorb', 'Oatly Zorb']);
  });

  it('puts a food with the word as typed before one a slip away', async () => {
    const { db, add } = list();
    add('fdc:1', 'Pita', null, { popularity: 1 });
    add('fdc:2', 'Pica');
    expect(await names(db, 'pica')).toEqual(['Pica', 'Pita']);
  });

  it('takes 8 long words with slips in them', async () => {
    const typed = Array.from({ length: 8 }, (_, i) => `abcdefghijklmn${i}`).join(' ');
    expect(await names(many(), typed.slice(0, 80))).toEqual([]);
  });
});

describe('the ways one barcode is written', () => {
  it('holds a US code as 12, 13 and 14 digits', () => {
    expect(formsOf('0012345678905')).toEqual(['0012345678905', '012345678905', '00012345678905']);
  });

  it('holds a short code of 8 digits as it is and padded', () => {
    expect(formsOf('96385074')).toContain('0000096385074');
  });

  it('is looked up through the index on codes, not by reading the whole list', () => {
    const { db } = list();
    const plan = db.rows("EXPLAIN QUERY PLAN SELECT * FROM foods WHERE barcode IN ('1', '2') ORDER BY confirmed DESC, id");
    expect(JSON.stringify(plan)).toContain('foods_barcode');
  });

  it('finds nothing for zeros alone', async () => {
    const { db, add } = list();
    add('fdc:1', 'Oat bar');
    expect(await inList(db as unknown as D1Database, '000000')).toBeNull();
  });
});

describe('a short UPC-E code, from a small package', () => {
  it.each([
    ['04252614', '042100005264'],
    ['425261', '042100005264'],
    ['01234531', '012300000451'],
    ['01234543', '012340000053'],
    ['01234558', '012345000058'],
  ])('%s stands for %s', (short, full) => {
    expect(upcaOf(short)).toBe(full);
  });

  it.each(['04252615', '96385074', '4252614', '042100005264'])('%s stands for no other code', (code) => {
    expect(upcaOf(code)).toBeNull();
  });

  const coded = (db: ReturnType<typeof list>['db'], id: string, barcode: string) =>
    db.rows(
      `INSERT INTO foods (id, source, kind, name, barcode, serving_label, kcal, confirmed, checked_at)
       VALUES (?, 'usda', 'brand', ?, ?, '1 cup', 100, 1, '2026-12-01')`,
      ...[id, id, barcode],
    );

  it.each(['04252614', '425261', '0042100005264'])('%s finds the food listed under its 12 digits', async (code) => {
    const { db } = list();
    coded(db, 'fdc:1', '042100005264');
    expect((await inList(db as unknown as D1Database, code))?.key).toBe('fdc:1');
  });

  it('is found in Open Food Facts by the 13 digits it stands for', async () => {
    const db = emptyD1(join(__dirname, '../../../../migrations-off'));
    db.rows(
      `INSERT INTO products (barcode, name, serving_label, kcal, confirmed, checked_at)
       VALUES ('0042100005264', 'Mints', '1', 5, 1, '2026-12-01')`,
    );
    expect((await inOpenFoodFacts(db as unknown as D1Database, '04252614'))?.name).toBe('Mints');
  });

  it('comes after a food listed under the 8 digits that were read', async () => {
    const { db } = list();
    coded(db, 'fdc:1', '042100005264');
    coded(db, 'fdc:2', '04252614');
    expect((await inList(db as unknown as D1Database, '04252614'))?.key).toBe('fdc:2');
  });
});

describe('a food source that fails', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const down = { prepare: () => ({ bind: () => ({ all: fails, first: fails }) }) };
  async function fails(): Promise<never> {
    throw Object.assign(new Error('no such table: what somebody typed'), { name: 'D1Error' });
  }
  const call = (more: object) => ({ env: { DB: down }, query: {}, params: {}, ...more }) as never;

  it.each([
    ['GET /v1/foods/search', 'list', () => searchFoods(call({ query: { q: 'kumquat' } }))],
    ['GET /v1/foods/barcode/{code}', 'list', () => lookUpBarcode(call({ params: { code: '09990000007' } }))],
    [
      'GET /v1/foods/barcode/{code}',
      'off',
      () => lookUpBarcode(call({ env: { DB: list().db, OFF_DB: down }, params: { code: '09990000007' } })),
    ],
  ])('%s writes one line that names the %s and the request, and nothing that was sent', async (route, source, asks) => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const answer = await asks();
    const { requestId } = (await answer.json()) as { requestId: string };
    expect(answer.status).toBe(502);
    expect(log.mock.calls).toEqual([[JSON.stringify({ route, source, error: 'D1Error', requestId })]]);
  });
});
