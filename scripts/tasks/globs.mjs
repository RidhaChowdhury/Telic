/** The small glob language of docs/tasks.json: `**` is any number of folders, `*` is anything inside one name. */

const segs = (g) => g.split('/').filter(Boolean);
const nameRe = (s) => new RegExp(`^${s.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*')}$`);

export function matches(glob, path) {
  const g = segs(glob);
  const p = segs(path);
  const go = (i, j) => {
    if (i === g.length) return j === p.length;
    if (g[i] === '**') return go(i + 1, j) || (j < p.length && go(i, j + 1));
    return j < p.length && nameRe(g[i]).test(p[j]) && go(i + 1, j + 1);
  };
  return go(0, 0);
}

/** Could one name match both patterns? */
function namesMeet(a, b) {
  const seen = new Set();
  const go = (i, j) => {
    const key = `${i},${j}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (i === a.length && j === b.length) return true;
    if (a[i] === '*') return go(i + 1, j) || (j < b.length && go(i, j + 1));
    if (b[j] === '*') return go(i, j + 1) || (i < a.length && go(i + 1, j));
    return i < a.length && j < b.length && a[i] === b[j] && go(i + 1, j + 1);
  };
  return go(0, 0);
}

/** Could any path match both globs? */
export function overlap(one, two) {
  const a = segs(one);
  const b = segs(two);
  const go = (i, j) => {
    if (i === a.length && j === b.length) return true;
    if (a[i] === '**') return go(i + 1, j) || (j < b.length && go(i, j + 1));
    if (b[j] === '**') return go(i, j + 1) || (i < a.length && go(i + 1, j));
    return i < a.length && j < b.length && namesMeet(a[i], b[j]) && go(i + 1, j + 1);
  };
  return go(0, 0);
}
