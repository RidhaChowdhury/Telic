/** Pose file -> shapes, camera and paint. */
import { G, body, skeleton } from './figure.mjs';
import { KIT } from './kit.mjs';
import { bound, camera, mix, project, render, srgb, step } from './render.mjs';
import { add, apply, at, dot, lerp, mad, mul, norm, rot, sub } from './vec.mjs';

/** One set of colours that sits on the light card (#ECE9E3) and the dark card (#1F1E1C). */
export const INK = { skin: '#D2C7B6', shorts: '#8C857A', hair: '#6B645A', shoe: '#5E5952', sole: '#B3AB9E', sock: '#C9BFAF', main: '#C23A2C', also: '#D08E7D', bar: '#A9A59D', steel: '#8B8780', iron: '#5A5651', pad: '#6C6760', cable: '#7E7A73', mat: '#A39B8D', wood: '#B49F80', wall: '#B9B2A6' };
const C = Object.fromEntries(Object.entries(INK).map(([k, v]) => [k, srgb(v)]));
const GLOSS = { bar: 0.35, steel: 0.12, iron: 0.1, skin: 0.05, main: 0.1, also: 0.07 };

const flip = (v) => v && [-v[0], v[1], v[2]];
const flipR = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? flip(v) : v]));
export const merge = (a, b) => { if (b === undefined) return a; if (Array.isArray(b) || typeof b !== 'object' || b === null || typeof a !== 'object' || Array.isArray(a) || !a) return b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o; };
/** Short form in the file -> both sides spelled out. `hands` and `feet` are the left side, mirrored. */
export function full(p) {
  const hl = merge(p.hands, p.handL), hr = merge(flipR(p.hands), p.handR), fl = merge(p.feet, p.footL), fr = merge(flipR(p.feet), p.footR);
  return { pelvis: p.pelvis, spine: p.spine, head: p.head, arms: { L: { ...hl, hand: hl.at }, R: { ...hr, hand: hr.at } }, legs: { L: { ...fl, foot: fl.at }, R: { ...fr, foot: fr.at } }, held: p.held, kit: p.kit ?? [] };
}
const num = (a, b, t) => (typeof a === 'number' && typeof b === 'number' ? a + (b - a) * t : Array.isArray(a) && Array.isArray(b) && a.length === b.length ? a.map((v, i) => num(v, b[i], t)) : a && b && typeof a === 'object' && !Array.isArray(a) ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, num(a[k] ?? b[k], b[k] ?? a[k], t)])) : t < 0.5 ? a : b);
/** The pose part way from start (0) to end (1). */
export const between = (ex, t) => { const a = full(ex.start), b = full(merge(ex.start, ex.end ?? {})); return t <= 0 ? a : t >= 1 ? b : num(a, b, t); };

export function build(ex, t, warn) {
  const p = between(ex, t), J = skeleton(p, warn), shapes = ex.empty ? [] : body(J), nBody = shapes.length;
  const L = J.armL.hand, R = J.armR.hand, mid = lerp(L, R, 0.5);
  const spot = (v) => (v === 'hands' ? mid : v === 'L' ? L : v === 'R' ? R : v === 'ankles' ? lerp(J.legL.an, J.legR.an, 0.5) : v === 'aL' ? J.legL.an : v === 'aR' ? J.legR.an : typeof v === 'string' && v.includes('+') ? add(spot(v.split('+')[0]), v.split('+')[1].split(',').map(Number)) : v);
  const kit = (o) => { const q = { ...o }; if (o.on) { const F = J[o.on]; for (const k of ['a', 'b', 'c', 'p']) if (Array.isArray(q[k])) q[k] = at(F, q[k]); if (q.axis) q.axis = apply(F.m, q.axis); q.frame = F.m; } for (const k of ['a', 'b', 'c', 'p']) if (q[k] !== undefined) q[k] = spot(q[k]); if (!KIT[o.type]) throw new Error(`Unknown kit "${o.type}"`); return KIT[o.type](q).map((s) => ({ ...s, fit: o.fit })); };
  for (const o of [...(ex.kit ?? []), ...p.kit]) shapes.push(...kit(o));
  const h = p.held ?? ex.held;
  if (h?.type === 'dumbbell') for (const a of h.only ? [J['arm' + h.only]] : [J.armL, J.armR]) shapes.push(...KIT.dumbbell({ ...h, c: a.hand, axis: a.grip }).map((s) => ({ ...s, fit: true })));
  else if (h) shapes.push(...kit({ fit: h.type === 'barbell' ? 'plates' : true, axis: norm(sub(L, R)), c: 'hands', ...h }));
  let low = 1; for (const s of shapes.slice(0, nBody)) for (const [q, r] of bound(s)) low = Math.min(low, q[1] - r);
  if (low < -0.02) warn?.(`${Math.round(-low * 1000)} mm under the floor`);
  return { shapes, nBody, J };
}

export function painter(sc, ex) {
  const { shapes, J } = sc, main = new Set(ex.muscles.main), also = new Set(ex.muscles.also ?? []);
  const col = shapes.map((s) => (ex.only && s.side !== ex.only ? (C[s.m] ? s.m : 'skin') : main.has(s.m) ? 'main' : also.has(s.m) ? 'also' : C[s.m] ? s.m : 'skin'));
  return (p, parts, tot) => {
    let c = [0, 0, 0], gloss = 0, red = 0, cloth = 0;
    for (const [i, v] of parts) {
      const f = v / tot, k = col[i], s = shapes[i]; let q = C[k];
      if (s.m === 'iron' && s.t === 'cyl' && s.r > 0.1) { const d = sub(p, s.a), n = norm(sub(s.b, s.a)), r = Math.sqrt(Math.max(0, dot(d, d) - dot(d, n) ** 2)) / s.r; q = mul(q, r > 0.36 && r < 0.8 ? 0.8 : 1.12); }
      c = mad(c, q, f); gloss += (GLOSS[k] ?? 0.03) * f; if (k === 'main' || k === 'also') red += f;
      if (s.g === G.legL || s.g === G.legR) { const l = s.g === G.legL ? J.legL : J.legR; if (s.m !== 'shoe' && s.m !== 'sole' && s.m !== 'sock') cloth += f * (1 - step(0.196, 0.2, dot(sub(p, l.hip), l.ta))); }
      else if (s.g === G.torso) cloth += f * (1 - step(0.088, 0.092, dot(sub(p, J.pel.o), J.pel.m[1])));
    }
    // shorts: a darker cloth; a tinted muscle still shows through it
    if (cloth > 0) c = mix(c, red > 0.5 ? mul(c, 0.84) : C.shorts, Math.min(1, cloth));
    return { c, gloss };
  };
}

/** One framing for every pose passed in, so start and end line up. `crop` trims [left, bottom, right, top] as parts of the whole. */
export function frame(ex, scenes, crop = ex.crop, aspect = 1) {
  const cam = camera(ex.camera ?? {}, [0, 0.9, 0]); let b = [9, 9, -9, -9];
  for (const sc of scenes) sc.shapes.forEach((s, i) => {
    if (i >= sc.nBody && (!s.fit || (s.fit === 'plates' && s.m === 'bar'))) return;
    for (const [q, r] of bound(s)) { const [x, y, k] = project(cam, q), e = r * k; b = [Math.min(b[0], x - e), Math.min(b[1], y - e), Math.max(b[2], x + e), Math.max(b[3], y + e)]; }
  });
  if (crop) { const [l, d, r, u] = crop, w = b[2] - b[0], h = b[3] - b[1]; b = [b[0] + l * w, b[1] + d * h, b[2] - r * w, b[3] - u * h]; }
  return { cam, view: { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, half: Math.max((b[2] - b[0]) / aspect, b[3] - b[1]) / 2 + (ex.pad ?? 0.05) } };
}
/** One picture. t: 0 start, 1 end, between for a frame of the movement, 'thumb' for the small one, framed on its own pose. */
export function draw(ex, t, size, ss, { aspect = 1, fit = aspect } = {}, warn = (m) => console.warn(`${ex.id}: ${m}`)) {
  const small = t === 'thumb'; if (small) t = ex.thumb === 'end' ? 1 : 0;
  const S = [0, 1].map((v) => build(ex, v, t === v ? warn : undefined)), sc = t <= 0 ? S[0] : t >= 1 ? S[1] : build(ex, t, warn), f = frame(ex, small ? [sc] : S, small ? ex.thumbCrop ?? ex.crop : ex.crop, fit);
  return render({ shapes: sc.shapes, ...f, size, aspect, ss, paint: painter(sc, ex) });
}
