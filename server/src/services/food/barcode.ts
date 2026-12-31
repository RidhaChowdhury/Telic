import type { D1Database } from '../../d1';

import { listed, open, type ListRow, type Row } from './item';

/**
 * Every way one code is written: as it came, and with the zeros in front that make 8, 12, 13 or 14 digits. An iPhone
 * reads the 12 digits under a US barcode as 13, and Open Food Facts keeps them as 13.
 */
export function formsOf(code: string): string[] {
  const bare = code.replace(/^0+/, '');
  const padded = [8, 12, 13, 14].filter((length) => length >= bare.length).map((length) => bare.padStart(length, '0'));
  return [...new Set([code, ...padded])];
}

/** The check digit of a UPC-A, from its first 11 digits. */
const checkOf = (digits: string) =>
  String((10 - ([...digits].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 1 : 3), 0) % 10)) % 10);

/**
 * The 12 digits that a short UPC-E stands for, on small packages, or null. 6 digits are the code alone. 8 are the
 * number system, those 6 and the check digit, which has to fit: an EAN-8 is 8 digits too and stands for no other code.
 */
export function upcaOf(code: string): string | null {
  const [, system = '0', six, check] = /^(?:([01])(?=\d{7}$))?(\d{6})(\d)?$/.exec(code) ?? [];
  if (!six || (code.length !== 6 && code.length !== 8)) return null;
  const [a, b, c, d, e, f] = six as unknown as [string, string, string, string, string, string];
  const rest =
    f <= '2'
      ? `${a}${b}${f}0000${c}${d}${e}`
      : f === '3'
        ? `${a}${b}${c}00000${d}${e}`
        : f === '4'
          ? `${a}${b}${c}${d}00000${e}`
          : `${a}${b}${c}${d}${e}0000${f}`;
  const full = `${system}${rest}`;
  return check === undefined || check === checkOf(full) ? `${full}${checkOf(full)}` : null;
}

/**
 * Every code to look for, and the SQL that puts a row with the code as it was read before one with the code it is short
 * for.
 */
function asked(code: string) {
  const full = upcaOf(code);
  const forms = [...new Set([...formsOf(code), ...(full ? formsOf(full) : [])])];
  return { forms, bare: code.replace(/^0+/, '') };
}

const AS_READ = "(ltrim(barcode, '0') = ?) DESC";

const marks = (forms: readonly string[]) => forms.map(() => '?').join(', ');

export async function inList(db: D1Database, code: string) {
  const { forms, bare } = asked(code);
  const row = await db
    .prepare(`SELECT * FROM foods WHERE barcode IN (${marks(forms)}) ORDER BY ${AS_READ}, confirmed DESC, id LIMIT 1`)
    .bind(...forms, bare)
    .first<ListRow>();
  return row && listed(row);
}

/** Our own copy of Open Food Facts, a database that holds nothing else. It is only ever read here. */
export async function inOpenFoodFacts(db: D1Database, code: string) {
  const { forms, bare } = asked(code);
  const row = await db
    .prepare(`SELECT * FROM products WHERE barcode IN (${marks(forms)}) ORDER BY ${AS_READ}, confirmed DESC, barcode LIMIT 1`)
    .bind(...forms, bare)
    .first<Row & { barcode: string }>();
  return row && open(row);
}
