import { emptyD1 } from '../../../../../tests/acceptance/data/d1';
import type { D1Database } from '../../../d1';
import { formsOf, inList } from '../barcode';
import { searchList, wordQuery } from '../search';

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
    ['chick brea', '"chick"* "brea"*'],
    ["Joe's O'Brien", '"Joe"* "O" "Brien"*'],
    ['m&m', '"m" "m"'],
    ['"peanut" OR NEAR(x*', '"peanut"* "OR"* "NEAR"* "x"'],
    ['crème 🥐', '"crème"*'],
  ])('%s', (typed, query) => {
    expect(wordQuery(typed)).toBe(query);
  });

  it.each(['""', '**', '%_', '🥚🥚', '- ^ : ( )', '  ', '\u0301\u0301'])('%j holds nothing to look for', (typed) => {
    expect(wordQuery(typed)).toBeNull();
  });

  it('takes the first 8 words', () => {
    expect(wordQuery('a1 a2 a3 a4 a5 a6 a7 a8 a9')?.split(' ')).toHaveLength(8);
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
