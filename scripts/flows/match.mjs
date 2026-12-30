/** Maestro's selectors over a snapshot (Orchestra.kt and Filters.kt of mobile-dev-inc/Maestro). */

/** The whole text has to match, whatever the case, and "." takes a new line too. A pattern that is no pattern is a word. */
export function pattern(source) {
  const text = String(source);
  const body = text.replace(/^(\(\?[imsu]+\))+/, '');
  let regex;
  try {
    regex = new RegExp(`(?<![\\s\\S])(?:${body})(?![\\s\\S])`, 'is');
  } catch {
    regex = null;
  }
  return (value) => [value, value.replace(/\n/g, ' ')].some((v) => v === text || (regex?.test(v) ?? false));
}

/** On the screen as a phone means it: a tenth of it or more, not covered and not transparent. */
export const onScreen = (nodes) => nodes.map((n, i) => ({ ...n, i })).filter((n) => n.shown >= 0.1);

const under = (nodes, n, root) => {
  for (let i = n.i; i >= 0; i = nodes[i].parent) if (i === root) return true;
  return false;
};

/** Every node that matches, the best first. */
export function find(nodes, sel, pool = onScreen(nodes)) {
  if (sel.childOf) {
    const parent = find(nodes, sel.childOf)[0];
    if (!parent) return [];
    pool = pool.filter((n) => under(nodes, n, parent.i));
  }
  let found = pool;
  const basic = [];
  if (sel.text !== undefined) {
    const says = pattern(sel.text);
    basic.push((n) => n.texts.some(says) || (sel.id !== undefined && !!n.holds && says(n.holds)));
  }
  if (sel.id !== undefined) {
    const is = pattern(sel.id);
    basic.push((n) => n.id !== null && is(n.id));
  }
  for (const [key, side] of [
    ['width', 'w'],
    ['height', 'h'],
  ]) {
    if (sel[key] !== undefined)
      basic.push((n) => Math.abs(Math.round(n[side]) - Number(sel[key])) <= Number(sel.tolerance ?? 0));
  }
  for (const key of ['enabled', 'selected', 'checked']) {
    if (sel[key] !== undefined) basic.push((n) => n[key] === (String(sel[key]) === 'true'));
  }
  if (basic.length) {
    found = found.filter((n) => basic.every((f) => f(n)));
    // The innermost of those that match.
    const outer = new Set();
    for (const n of found) for (let i = n.parent; i >= 0; i = nodes[i].parent) outer.add(i);
    found = found.filter((n) => !outer.has(n.i));
  }

  const far = (a, b) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
  for (const [key, holds] of [
    ['below', (n, o) => n.y > o.y],
    ['above', (n, o) => n.y < o.y],
    ['leftOf', (n, o) => n.x < o.x],
    ['rightOf', (n, o) => n.x > o.x],
  ]) {
    if (!sel[key]) continue;
    const others = find(nodes, sel[key]);
    found = found
      .map((n) => [n, Math.min(...others.filter((o) => holds(n, o)).map((o) => far(n, o)))])
      .filter(([, d]) => d !== Infinity)
      .sort((a, b) => a[1] - b[1])
      .map(([n]) => n);
  }
  if (sel.containsChild) {
    const parents = new Set(find(nodes, sel.containsChild).map((c) => c.parent));
    found = found.filter((n) => parents.has(n.i));
  }
  for (const wanted of sel.containsDescendants ?? []) {
    const inner = find(nodes, wanted);
    found = found.filter((n) => inner.some((c) => c.i !== n.i && under(nodes, c, n.i)));
  }

  if (sel.index !== undefined) {
    const sorted = [...found].sort((a, b) => a.y - b.y || a.x - b.x);
    const at = sorted.at(Number(sel.index));
    return at ? [at] : [];
  }
  return [...found].sort((a, b) => Number(b.clickable) - Number(a.clickable));
}

export const describe = (sel) => JSON.stringify(sel);
