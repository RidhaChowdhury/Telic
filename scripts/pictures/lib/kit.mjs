/** Gym equipment, built from a few plain shapes. Each builder returns shapes for the renderer. */
import { G } from './figure.mjs';
import { add, compose, cross, mad, norm, rot } from './vec.mjs';

const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const tube = (a, b, r = 0.025, m = 'steel') => ({ t: 'cone', a, b, r1: r, r2: r, g: G.kit, m });
const cyl = (a, b, r, m = 'iron', round = 0.006) => ({ t: 'cyl', a, b, r, round, g: G.kit, m });
const box = (c, h, m = 'steel', M = ID, r = 0.012) => ({ t: 'box', c, m3: M, h, r: Math.min(r, ...h), g: G.kit, m });
const X = [1, 0, 0];

export const KIT = {
  tube: (o) => [tube(o.a, o.b, o.r, o.m)],
  cable: (o) => [tube(o.a, o.b, 0.006, 'cable')],
  cyl: (o) => [cyl(o.a, o.b, o.r, o.m, o.round)],
  box: (o) => [box(o.c, o.h, o.m, o.frame ? compose(o.frame, rot(o.turn ?? [0, 0, 0])) : rot(o.turn ?? [0, 0, 0]), o.r)],
  /** Olympic bar through `c` along `axis`. `plates` lists plate radii from the inside out. */
  barbell({ c, axis = X, plates = [0.225], len: L = 2.0 }) {
    const n = norm(axis), out = [cyl(mad(c, n, -0.655), mad(c, n, 0.655), 0.0145, 'bar')];
    for (const s of [-1, 1]) {
      out.push(cyl(mad(c, n, s * 0.655), mad(c, n, s * L / 2), 0.025, 'bar'), cyl(mad(c, n, s * 0.645), mad(c, n, s * 0.665), 0.04, 'bar'));
      let d = 0.668; for (const r of plates) { const w = r > 0.2 ? 0.05 : r > 0.15 ? 0.036 : 0.026; out.push(cyl(mad(c, n, s * d), mad(c, n, s * (d + w)), r, 'iron', 0.012)); d += w + 0.003; }
    }
    return out;
  },
  dumbbell({ c, axis = X, r = 0.062 }) {
    const n = norm(axis), out = [cyl(mad(c, n, -0.07), mad(c, n, 0.07), 0.0155, 'bar')];
    for (const s of [-1, 1]) out.push(cyl(mad(c, n, s * 0.064), mad(c, n, s * (0.064 + r * 1.25)), r, 'iron', 0.014));
    return out;
  },
  /** Kettlebell hanging from its handle, which sits at `c`. */
  kettlebell({ c, axis = X, r = 0.095, down = [0, -1, 0] }) {
    const n = norm(axis), d = norm(down), b = mad(c, d, 0.17), a1 = mad(c, n, 0.055), a2 = mad(c, n, -0.055);
    return [cyl(a1, a2, 0.0165, 'iron'), tube(a1, mad(mad(c, n, 0.075), d, 0.1), 0.0165, 'iron'), tube(a2, mad(mad(c, n, -0.075), d, 0.1), 0.0165, 'iron'), { t: 'ell', c: b, m3: ID, r: [r, r * 0.95, r], g: G.kit, m: 'iron' }];
  },
  /** Cambered curl bar with small plates. */
  ezbar({ c, axis = X, r = 0.12 }) {
    const n = norm(axis), u = [0, 1, 0], pt = (x, y) => mad(mad(c, n, x), u, y), xs = [[-0.36, 0], [-0.22, 0], [-0.13, 0.03], [-0.05, 0], [0.05, 0], [0.13, 0.03], [0.22, 0], [0.36, 0]], out = [];
    for (let i = 0; i < 7; i++) out.push(tube(pt(...xs[i]), pt(...xs[i + 1]), 0.0145, 'bar'));
    for (const s of [-1, 1]) out.push(tube(pt(s * 0.36, 0), pt(s * 0.52, 0), 0.025, 'bar'), cyl(pt(s * 0.37, 0), pt(s * 0.41, 0), r));
    return out;
  },
  /** Bench: `p` is the middle of the seat top. `back` in degrees up from flat. The head end points to -z. */
  bench({ p = [0, 0.43, 0], back = 0, seat = 0.0, long = 0.74, short = 0.4, w = 0.14, legs = true }) {
    const out = [], hinge = add(p, [0, 0, -short / 2]), a = back * Math.PI / 180, up = [0, Math.sin(a), -Math.cos(a)], n = [0, Math.cos(a), Math.sin(a)];
    const s = seat * Math.PI / 180, sf = [0, Math.sin(s), Math.cos(s)], sn = [0, Math.cos(s), -Math.sin(s)];
    out.push(box(mad(mad(hinge, sf, short / 2), sn, -0.03), [w, 0.03, short / 2 - 0.006], 'pad', [X, sn, sf], 0.02));
    out.push(box(mad(mad(hinge, up, long / 2), n, -0.03), [w, 0.03, long / 2 - 0.006], 'pad', [X, n, up], 0.02));
    if (legs) {
      const f = add(p, [0, -0.075, short * 0.3]), b = mad(mad(hinge, up, long * 0.72), n, -0.075);
      out.push(box([p[0], p[1] - 0.085, p[2] - 0.12], [0.03, 0.022, 0.3], 'steel'));
      out.push(tube(f, [f[0], 0.04, f[2] + 0.02], 0.024), box([f[0], 0.025, f[2] + 0.02], [0.2, 0.024, 0.028], 'steel'));
      const bz = back > 20 ? p[2] - 0.42 : b[2]; out.push(tube(b, [b[0], 0.04, bz], 0.024), box([b[0], 0.025, bz], [0.2, 0.024, 0.028], 'steel'));
      if (back > 20) out.push(tube([p[0], 0.05, f[2]], [p[0], 0.05, bz], 0.022));
    }
    return out;
  },
  /** Cable column with the pulley at height `y`. */
  column({ p, y = 2.05, h = 2.2, face = [0, 0, 1], stack = true }) {
    const f = norm(face), s = cross([0, 1, 0], f), M = [s, [0, 1, 0], f], out = [box([p[0], 0.025, p[2]], [0.22, 0.025, 0.2], 'steel', M)];
    for (const k of [-1, 1]) { const b = mad(p, s, k * 0.13); out.push(tube([b[0], 0.03, b[2]], [b[0], h, b[2]], 0.026)); }
    const t = mad(p, s, 0.13), u = mad(p, s, -0.13); out.push(tube([t[0], h, t[2]], [u[0], h, u[2]], 0.026));
    if (stack) for (let i = 0; i < 9; i++) out.push(box([p[0], 0.1 + i * 0.058, p[2]], [0.095, 0.0255, 0.05], 'iron', M, 0.006));
    if (stack) out.push(tube([p[0], 0.6, p[2]], [p[0], h, p[2]], 0.006, 'cable'));
    const q = mad([p[0], y, p[2]], f, 0.06); out.push(cyl(mad(q, s, -0.014), mad(q, s, 0.014), 0.05, 'iron'), box(mad([p[0], y, p[2]], f, 0.02), [0.13, 0.03, 0.03], 'steel', M));
    return out;
  },
  /** Uprights with a hook at `y`; for squats, presses and pulls from pins. */
  rack({ z = 0, x = 0.56, h = 2.15, y, depth = 0 }) {
    const out = []; for (const s of [-1, 1]) { out.push(box([s * x, h / 2, z], [0.03, h / 2, 0.03], 'steel'), box([s * x, 0.025, z + depth / 2], [0.035, 0.025, 0.24 + Math.abs(depth) / 2], 'steel')); if (y) out.push(box([s * x, y - 0.035, z + 0.05], [0.022, 0.014, 0.045], 'iron')); }
    out.push(box([0, h, z], [x, 0.03, 0.03], 'steel')); return out;
  },
  /** Wide pulldown bar with angled ends. */
  latbar({ c, w = 1.1, drop = 0.09 }) { const k = w / 2 - 0.13, a = [c[0] - k, c[1], c[2]], b = [c[0] + k, c[1], c[2]]; return [tube(a, b, 0.0145, 'bar'), tube(a, add(a, [-0.13, -drop, 0]), 0.0145, 'bar'), tube(b, add(b, [0.13, -drop, 0]), 0.0145, 'bar')]; },
  block({ c, h }) { return [box(c, h, 'wood', ID, 0.02)]; },
  mat({ c = [0, 0.012, 0], w = 0.36, l = 0.95 }) { return [box(c, [w, 0.012, l], 'mat', ID, 0.012)]; },
};
