/**
 * Records as a spreadsheet reads them: their fields as columns, named on the first row. A field that holds more than one
 * value is written as JSON.
 *
 * A spreadsheet runs text that starts with =, +, - or @ as a formula, and a food's name can come from a public list. An
 * apostrophe in front keeps it text. Numbers stay numbers. The JSON export has every value exactly as it is stored.
 */
export function toCsv(rows: readonly object[]): string {
  const names = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const cell = (value: unknown) => {
    if (value === null || value === undefined) return '';
    const plain = typeof value === 'object' ? JSON.stringify(value) : String(value);
    const text = typeof value === 'string' && /^\s*[=+\-@]/.test(value) ? `'${plain}` : plain;
    return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [names, ...rows.map((row) => names.map((name) => (row as Record<string, unknown>)[name]))];
  return lines.map((line) => line.map(cell).join(',')).join('\r\n');
}
