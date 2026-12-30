import { strFromU8, unzipSync } from 'fflate';

/** Rows of text from a CSV or Excel file. Throws if the file is neither. */
export function readTable(bytes: Uint8Array): string[][] {
  // Excel files are zip archives, which start with "PK".
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return zipped ? readXlsx(bytes) : readCsv(strFromU8(bytes));
}

export function readCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.slice(0, src.search(/[\r\n]|$/));
  const comma = firstLine.split(',').length >= firstLine.split(';').length ? ',' : ';';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === comma) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) rows.push([...row, cell]);
  return rows;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, e: string) =>
    e[0] === '#'
      ? String.fromCodePoint(e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
      : (ENTITIES[e] ?? whole),
  );
/** All the text inside an XML fragment: rich text is split over several <t> tags. */
const textIn = (xml: string) => unescape([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

const columnIndex = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** The sheet with a "Reps" column, else the first. Reads values only: no formulas or formatting. */
function readXlsx(bytes: Uint8Array): string[][] {
  const files = unzipSync(bytes, {
    filter: (f) => f.name === 'xl/sharedStrings.xml' || f.name.startsWith('xl/worksheets/sheet'),
  });
  const shared = files['xl/sharedStrings.xml']
    ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => textIn(m[1]!))
    : [];
  const sheets = Object.keys(files)
    .filter((n) => n.startsWith('xl/worksheets/sheet'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((n) => readSheet(strFromU8(files[n]!), shared));
  if (sheets.length === 0) throw new Error('No sheets in this file');
  return sheets.find((rows) => rows.slice(0, 5).some((r) => r.some((c) => c.trim().toLowerCase() === 'reps'))) ?? sheets[0]!;
}

function readSheet(xml: string, shared: readonly string[]): string[][] {
  return [...xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map((r) => {
    const row: string[] = [];
    for (const m of r[1]!.matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = m[1] ?? '';
      const ref = /\sr="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const kind = /\st="(\w+)"/.exec(attrs)?.[1];
      const inner = m[2] ?? '';
      const value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
      const i = ref ? columnIndex(ref) : row.length;
      while (row.length < i) row.push('');
      row[i] = kind === 's' ? (shared[Number(value)] ?? '') : kind === 'inlineStr' ? textIn(inner) : unescape(value);
    }
    return row;
  });
}
