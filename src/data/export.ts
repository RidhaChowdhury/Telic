import { strToU8, zipSync } from 'fflate';

import { toCsv } from '@/domain/csv';

export type ExportFormat = 'csv' | 'json';
/** The records of each kind, by the name of the kind. */
export type ExportRecords = Readonly<Record<string, readonly object[]>>;

/** Tells a spreadsheet that the text is UTF-8, so names in any alphabet come out right. */
const UTF8_MARK = '\uFEFF';

/** One zip with a file for each kind: food.csv or food.json. Made on the phone, with no server. */
export function exportZip(records: ExportRecords, format: ExportFormat): Uint8Array {
  const file = (rows: readonly object[]) =>
    strToU8(format === 'json' ? JSON.stringify(rows, null, 2) : `${UTF8_MARK}${toCsv(rows)}`);
  return zipSync(Object.fromEntries(Object.entries(records).map(([kind, rows]) => [`${kind}.${format}`, file(rows)])));
}
