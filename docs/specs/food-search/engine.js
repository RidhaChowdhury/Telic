/* Telic food search: words, amounts, typos, order. Pure functions, no phone or browser parts. Port to src/domain/foodSearch.ts as is.
   The canvas (Food-Find.dc.html) runs this same code. */
/* ---- the search engine: words, amounts, typos, order. SPEC.md section C has the same rules in words ---- */
const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, '').replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').replace(/&/g, ' and ').replace(/[^a-z0-9.%/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const one = (w) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 4 && /(s|x|ch|sh|o)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const SAME = { yoghurt: 'yogurt', oj: 'orange juice', pb: 'peanut butter', evoo: 'olive oil', chix: 'chicken', veg: 'vegetable', choc: 'chocolate', capsicum: 'bell pepper', courgette: 'zucchini', sammich: 'sandwich', bbq: 'barbecue', 'pbandj': 'pbj' };
const LOOSE = new Set(['of', 'the', 'a', 'an', 'my', 'some', 'with', 'and', 'in', 'on', 'from', 'large', 'medium', 'small', 'big', 'fresh', 'plain', 'cooked', 'homemade']);
const words = (t) => plain(t).split(' ').filter(Boolean).flatMap((w) => (SAME[w] || w).split(' ')).map(one);
const UNIT = {}; Object.entries({ g: 'g gr gram grams', kg: 'kg kilo kilos', oz: 'oz ounce ounces', lb: 'lb lbs pound pounds', ml: 'ml', l: 'l liter liters litre litres', cup: 'cup cups', tbsp: 'tbsp tbs tablespoon tablespoons', tsp: 'tsp teaspoon teaspoons', slice: 'slice slices', piece: 'piece pieces pc pcs', scoop: 'scoop scoops', can: 'can cans', bowl: 'bowl bowls', serving: 'serving servings portion portions', container: 'container containers tub tubs pot pots', bar: 'bar bars', bottle: 'bottle bottles', glass: 'glass glasses' }).forEach(([u, l]) => l.split(' ').forEach((w) => { UNIT[w] = u; }));
const UN = Object.keys(UNIT).sort((a, b) => b.length - a.length).join('|'), NUM = '(?:\\d+ \\d/\\d|\\d/\\d|\\d*\\.?\\d+)';
const GRAMS = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 }, ML = { ml: 1, l: 1000, cup: 240, tbsp: 15, tsp: 5, glass: 240 };
const SAID = { half: '1/2', quarter: '1/4', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', twelve: '12', dozen: '12', couple: '2' };
const value = (t) => t.split(' ').reduce((a, x) => { const [n, d] = x.split('/'); return a + (d ? n / d : +n); }, 0);
/* "200g chicken" -> 200, g, chicken. "chicken 200g", "eggs x2" and "half a cup of oats" work too. "2% milk" and "90% lean beef" have no amount */
const amount = (raw) => {
  let t = plain(raw).replace(/\bpb ?(and|n) ?j\b/, 'pbj').replace(/^(a|an) (?=(half|quarter|couple|dozen)\b)/, '').replace(/^half (a |an )?dozen\b/, '6').replace(/^(half|quarter|couple|dozen|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b( of)?( (a|an)\b)?/, (m, w) => SAID[w]);
  const art = /^(a|an) (.+)$/.exec(t); if (art) t = '1 ' + art[2];
  let m = new RegExp('^(' + NUM + ')(?![\\d%./])\\s*(?:x\\s+)?(?:(' + UN + ')\\b)?\\s*(?:of\\s+)?(.+)$').exec(t); if (m && m[3] && !/^(up|eleven)\b/.test(m[3])) return { n: value(m[1]), u: m[2] ? UNIT[m[2]] : '', t: m[3], art: !!art };
  m = new RegExp('^(.*[a-z%].*?)\\s+x?\\s*(' + NUM + ')(?![\\d%./])\\s*(' + UN + ')?$').exec(t); if (m) return { n: value(m[2]), u: m[3] ? UNIT[m[3]] : '', t: m[1] };
  return { n: 0, u: '', t };
};
/* a line with only calories in it: "450 kcal", "300 cal 25p" */
const caloriesOnly = (raw) => { const m = /^(\d{2,4})\s*(?:k?cals?|calories)(?:\s+(\d{1,3})\s*g?\s*(?:p|pro|protein))?$/.exec(plain(raw)); return m ? { k: +m[1], p: +(m[2] || 0) } : null; };
/* how far apart two words are, counting a swap of neighbours as one slip */
const slips = (a, b, max) => {
  if (Math.abs(a.length - b.length) > max) return 99; let p2 = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) { r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], p2[j - 2] + 1); } p2 = p; p = r; }
  return p[b.length];
};
/* one typed word against one word of the food, 0 to 1 */
const seen = new Map();
const near = (t, w) => { let m = seen.get(t); if (!m) { if (seen.size > 60) seen.clear(); seen.set(t, (m = new Map())); } let v = m.get(w); if (v === undefined) m.set(w, (v = close(t, w))); return v; };
const close = (t, w) => {
  if (t === w) return 1; if (w.startsWith(t)) return 0.8 + 0.15 * (t.length / w.length); if (t.length < 4) return 0; if (w.includes(t)) return 0.55; if (t[0] !== w[0] && t[1] !== w[1]) return 0;
  const max = t.length >= 8 ? 2 : 1; if (t[0] !== w[0] && t.length < 6) return 0;
  const d = slips(t, w, max); if (d <= max) return 0.8 - 0.1 * d;
  if (w.length > t.length) { let b = 99; for (const n of [t.length - 1, t.length, t.length + 1]) b = Math.min(b, slips(t, w.slice(0, n), 1)); if (b <= 1) return 0.55; }
  return 0;
};
const cards = new Map();
/* a food as the engine sees it: the main words of its name, the rest, its brand, and other words people use */
const card = (id, F) => { const k = id + F.n + F.b; if (!cards.has(k)) { const [a, ...r] = F.n.split(','), h = words(a); cards.set(k, { h, r: words(r.join(' ')), b: words(F.b || ''), a: words(F.aka || ''), j: h.slice(1).map((w, i) => h[i] + w) }); } return cards.get(k); };
/* the order: words first, then how much of the name was asked for, then what you eat, what everybody eats, and whose numbers they are */
const score = (id, F, t, allow) => {
  const c = card(id, F), hit = new Set(); let sum = 0, len = 0, miss = 0;
  for (const w of t) {
    let best = 0; const see = (l, f, mark) => l.forEach((x, i) => { const v = near(w, x) * f; if (v > best) best = v; if (mark && v > 0.5) hit.add(i); });
    see(c.h, 1, true); see(c.r, 0.94); see(c.a, 0.95); see(c.b, 0.97); see(c.j, 0.97);
    if (!best) { if (LOOSE.has(w)) continue; miss++; if (miss > allow) return null; }
    sum += best * w.length; len += w.length;
  }
  if (!len) return null; const T = sum / len; if (T < 0.45) return null;
  const aka = c.a.some((x) => t.some((w) => near(w, x) >= 0.8)), C = hit.size ? hit.size / c.h.length : aka ? 0.6 : 0, H = hit.has(c.h.length - 1) || (aka && !hit.size) ? 1 : hit.has(0) ? 0.7 : 0, asked = !F.net || (C === 1 && c.h.length > 1) || c.b.some((x) => t.some((w) => near(w, x) >= 0.75));
  return { id, T, C, mine: !!F.mine && (H > 0 || C >= 0.5 || c.b.some((x) => t.some((w) => near(w, x) >= 0.75))), S: (asked ? 0 : -8) + 60 * T + 15 * C + 10 * H + 12 * (F.pop === undefined ? 0.5 : F.pop) + 25 * (F.mine || 0) + 4 * (F.mark === 'ok' ? 1 : F.mark === 'est' ? 0.3 : 0.8) };
};
/* the amount that was typed, in the food's own unit. Null when this food can't be measured that way: then the usual amount stands */
const COUNTED = (u) => !['g', 'oz', 'cup', 'tbsp', 'tsp', 'container'].includes(u);
const take = (F, A) => {
  if (!A || !A.n) return null; const { n, u } = A, ok = (q, unit) => (q > 0 && q <= 2000 ? { q, unit } : null), usual = F.q || 1;
  if (!u) return COUNTED(F.u) || F.u === 'cup' || F.u === 'tbsp' || F.u === 'tsp' || F.u === 'container' ? ok(n, F.u) : F.u === 'g' ? ok(n >= 15 ? n : n * usual, 'g') : ok(n * usual, F.u);
  if (u === F.u) return ok(n, F.u); if (GRAMS[u]) return F.g ? ok((n * GRAMS[u]) / F.g, u === 'oz' || u === 'lb' ? 'oz' : 'g') : null;
  if (ML[u] && ML[F.u]) return ok((n * ML[u]) / ML[F.u], (F.u === 'tbsp' && u === 'tsp') || (F.u === 'cup' && (u === 'tbsp' || u === 'tsp')) ? 'tbsp' : F.u);
  if (u === 'serving' || u === 'bowl') return ok(n * usual, F.u); if ((u === 'piece' || u === 'glass' || u === 'can' || u === 'bottle') && COUNTED(F.u)) return ok(n, F.u);
  return null;
};
/* several foods in one line. A comma, a plus or a new number always starts the next food. "and" and "with" do too, unless one food has them in its name */
const cut = (raw, isOne) => raw.split(/[,+;\n]|\bplus\b/i).flatMap((x) => x.replace(new RegExp('([a-z)])\\s+(?=' + NUM + '\\s*(?:(?:' + UN + ')\\b)?\\s+(?!(?:' + UN + ')\\b)[a-z]{2,})', 'gi'), '$1\n').split('\n')).flatMap((x) => (/\s(and|with)\s|&/i.test(x) && !isOne(x) ? x.split(/\s+(?:and|with)\s+|\s*&\s*/i) : [x])).map((x) => x.trim()).filter((x) => /[a-z]/i.test(x));
/* find foods for one piece. all: [id, food]. Best first */
const look = (all, piece, at, line) => {
  const A = amount(piece), t = words(A.t); if (!t.length) return { A, t, list: [] };
  const go = (allow) => all.map(([id, F], i) => { const r = score(id, F, t, allow); if (!r) return null; r.i = i; r.fits = !A.n || !!take(F, A); if (!r.fits) r.S -= 15; if (at && F.b === at) r.S += 14; if (line && r.C < 0.5) r.S -= 25 * (F.mine || 0); return r; }).filter(Boolean).sort((a, b) => b.S - a.S || a.i - b.i);
  let list = go(0); if (!list.length && t.length > 1) list = go(1); const top = list.reduce((m, r) => Math.max(m, r.T), 0); list = list.filter((r) => r.T >= top - 0.35); const own = (r) => r.mine && r.fits && r.T >= top - 0.12 && (!line || r.C >= 0.5);
  return { A, t, list: list.filter(own).concat(list.filter((r) => !own(r))), own: list.filter(own).length };
};
const oneFood = (all) => (x) => { const c = plain(amount(x).t), t = words(c); return all.some(([id, F]) => / (and|with) /.test(' ' + plain(F.n) + ' ') && score(id, F, t, 0) && t.every((w) => ['and', 'with'].includes(w) || card(id, F).h.concat(card(id, F).r).some((y) => near(w, y) >= 0.55))) || t.includes('pbj') || t.includes('macaroni'); };

/* For a big list. Build once: every word -> the foods that have it. A typed word is compared with each different word once, not with every food.
   Then only foods that match every typed word are scored, with the same score() */
const buildIndex = (all) => { const post = new Map(); all.forEach(([id, F], i) => { const c = card(id, F); new Set([...c.h, ...c.r, ...c.a, ...c.b, ...c.j]).forEach((w) => { if (!post.has(w)) post.set(w, []); post.get(w).push(i); }); }); return { all, post }; };
const narrow = (ix, piece) => {
  const must = words(amount(piece).t).filter((w) => !LOOSE.has(w)), loose = words(amount(piece).t); const sets = (must.length ? must : loose).map((t) => { const s = new Set(); for (const [w, l] of ix.post) if (near(t, w) > 0) l.forEach((i) => s.add(i)); return s; });
  if (!sets.length) return []; sets.sort((a, b) => a.size - b.size); let keep = [...sets[0]].filter((i) => sets.every((s) => s.has(i)));
  if (!keep.length && sets.length > 1) { const n = new Map(); sets.forEach((s) => s.forEach((i) => n.set(i, (n.get(i) || 0) + 1))); keep = [...n].filter((x) => x[1] >= sets.length - 1).map((x) => x[0]); }
  return keep.sort((a, b) => a - b).map((i) => ix.all[i]);
};
const lookIn = (ix, piece, at, line) => look(narrow(ix, piece), piece, at, line);

module.exports = { buildIndex, lookIn, plain, words, amount, caloriesOnly, slips, near, score, take, cut, look, oneFood };
