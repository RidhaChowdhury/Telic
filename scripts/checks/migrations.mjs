/**
 * Shipped migrations never change. "Shipped" means: on the release branch.
 *  - the phone: entries of MIGRATIONS in src/data/db/migrations.ts. New ones go at the end.
 *  - the server: files in server/migrations. New ones get the next number.
 */
export const PHONE_MIGRATIONS = 'src/data/db/migrations.ts';
export const isMigration = (path) => path === PHONE_MIGRATIONS || /^server\/migrations\/.+\.sql$/.test(path);

/** The entries of the MIGRATIONS array as text, with spaces evened out. Null when it cannot be read. */
export function entries(source) {
  const start = source.search(/\bMIGRATIONS\b[^=;]*=\s*\[/);
  if (start < 0) return null;
  let i = source.indexOf('[', source.indexOf('=', start)) + 1;
  const out = [];
  let from = i;
  let depth = 0;
  let quote = null;
  const push = (end) => {
    const text = source.slice(from, end).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/[^\n]*/g, ' ').replace(/\s+/g, ' ').replace(/,\s*([\]})])/g, ' $1').trim();
    if (text) out.push(text);
  };
  for (; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
    } else if (c === '/' && source[i + 1] === '/') i = source.indexOf('\n', i);
    else if (c === '/' && source[i + 1] === '*') i = source.indexOf('*/', i) + 1;
    else if (c === "'" || c === '"' || c === '`') quote = c;
    else if ('[{('.includes(c)) depth++;
    else if (c === ']' && depth === 0) {
      push(i);
      return out;
    } else if (']})'.includes(c)) depth--;
    else if (c === ',' && depth === 0) {
      push(i);
      from = i + 1;
    }
    if (i < 0) return null;
  }
  return null;
}

/** Did a shipped part change? `after` null means deleted, or not known, which counts as changed. */
export function frozenChanged(path, before, after) {
  if (after === null) return true;
  if (path !== PHONE_MIGRATIONS) return before.replace(/\r\n/g, '\n') !== after.replace(/\r\n/g, '\n');
  const old = entries(before);
  const now = entries(after);
  return !old || !now || old.some((e, i) => now[i] !== e);
}
