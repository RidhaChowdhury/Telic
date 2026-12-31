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

const marks = (forms: readonly string[]) => forms.map(() => '?').join(', ');

export async function inList(db: D1Database, code: string) {
  const forms = formsOf(code);
  const row = await db
    .prepare(`SELECT * FROM foods WHERE barcode IN (${marks(forms)}) ORDER BY confirmed DESC, id LIMIT 1`)
    .bind(...forms)
    .first<ListRow>();
  return row && listed(row);
}

/** Our own copy of Open Food Facts, a database that holds nothing else. It is only ever read here. */
export async function inOpenFoodFacts(db: D1Database, code: string) {
  const forms = formsOf(code);
  const row = await db
    .prepare(`SELECT * FROM products WHERE barcode IN (${marks(forms)}) ORDER BY confirmed DESC, barcode LIMIT 1`)
    .bind(...forms)
    .first<Row & { barcode: string }>();
  return row && open(row);
}
