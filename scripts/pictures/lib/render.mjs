/** Distance-field renderer. Shapes in, RGBA out. No dependencies: runs anywhere Node runs, same pixels every time. */
import { add, cross, dot, len, mad, mul, norm, sub } from './vec.mjs';

const N = 20, CONE = 0, ELL = 1, BOX = 2, CYL = 3;
/** Pack shapes into one flat array: fast to walk, and the bound comes first so most shapes are skipped. */
function pack(shapes) {
  const D = new Float64Array(shapes.length * N), I = new Int32Array(shapes.length * 2);
  shapes.forEach((s, i) => {
    const o = i * N; let c, R;
    if (s.t === 'cone') {
      const ba = sub(s.b, s.a), l2 = Math.max(dot(ba, ba), 1e-9), l = Math.sqrt(l2); let { r1, r2 } = s;
      if (Math.abs(r1 - r2) > l * 0.98) r2 = r1 + Math.sign(r2 - r1) * l * 0.98;
      const rr = r1 - r2; D.set([...s.a, ...ba, r1, r2, l2, rr, l2 - rr * rr, 1 / l2], o + 5); c = mad(s.a, ba, 0.5); R = l / 2 + Math.max(r1, r2); I[i * 2] = CONE;
    } else if (s.t === 'ell') { D.set([...s.c, ...s.m3[0], ...s.m3[1], ...s.m3[2], ...s.r], o + 5); c = s.c; R = Math.max(...s.r); I[i * 2] = ELL; }
    else if (s.t === 'box') { D.set([...s.c, ...s.m3[0], ...s.m3[1], ...s.m3[2], ...s.h], o + 5); D[o + 4] = s.r ?? 0.006; c = s.c; R = len(s.h) + 0.001; I[i * 2] = BOX; }
    else { const ax = sub(s.b, s.a), l = len(ax); D.set([...mad(s.a, ax, 0.5), ...mul(ax, 1 / l), l / 2, s.r, s.round ?? 0.004], o + 5); c = mad(s.a, ax, 0.5); R = Math.hypot(l / 2, s.r); I[i * 2] = CYL; }
    D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = R; if (s.t !== 'box') D[o + 4] = s.k ?? 0;
    I[i * 2 + 1] = s.g;
  });
  return { D, I, n: shapes.length };
}
function shape(D, T, o, x, y, z) {
  const q = o + 5;
  if (T === CONE) {
    const px = x - D[q], py = y - D[q + 1], pz = z - D[q + 2], bx = D[q + 3], by = D[q + 4], bz = D[q + 5], r1 = D[q + 6], r2 = D[q + 7], l2 = D[q + 8], rr = D[q + 9], a2 = D[q + 10], il = D[q + 11];
    const yy = px * bx + py * by + pz * bz, zz = yy - l2, ex = px * l2 - bx * yy, ey = py * l2 - by * yy, ez = pz * l2 - bz * yy, x2 = ex * ex + ey * ey + ez * ez, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il - r1;
    return (Math.sqrt(x2 * a2 * il) + yy * rr) * il - r1;
  }
  const px = x - D[q], py = y - D[q + 1], pz = z - D[q + 2];
  if (T === CYL) {
    const h = px * D[q + 3] + py * D[q + 4] + pz * D[q + 5], ro = D[q + 8], rad = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - h * h)), dx = rad - D[q + 7] + ro, dy = Math.abs(h) - D[q + 6] + ro;
    return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - ro;
  }
  const u = px * D[q + 3] + py * D[q + 4] + pz * D[q + 5], v = px * D[q + 6] + py * D[q + 7] + pz * D[q + 8], w = px * D[q + 9] + py * D[q + 10] + pz * D[q + 11], a = D[q + 12], b = D[q + 13], c = D[q + 14];
  if (T === ELL) { const k0 = Math.sqrt((u / a) ** 2 + (v / b) ** 2 + (w / c) ** 2), k1 = Math.sqrt((u / a / a) ** 2 + (v / b / b) ** 2 + (w / c / c) ** 2); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; }
  const ro = D[o + 4], dx = Math.abs(u) - a + ro, dy = Math.abs(v) - b + ro, dz = Math.abs(w) - c + ro;
  return Math.min(Math.max(dx, dy, dz), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) - ro;
}
const smin = (a, b, k) => { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return (a < b ? a : b) - h * h * k * 0.25; };
const SEAM = 0.016, gd = new Float64Array(6);
/** Distance to the scene, over `L` (n entries of shape indices). */
function field(S, L, n, x, y, z) {
  const { D, I } = S; gd[0] = gd[1] = gd[2] = gd[3] = gd[4] = gd[5] = 1e3; let best = 1e3;
  for (let j = 0; j < n; j++) {
    const i = L[j], o = i * N, dx = x - D[o], dy = y - D[o + 1], dz = z - D[o + 2], far = D[o + 3] + best + 0.035;
    if (dx * dx + dy * dy + dz * dz > far * far) continue;
    const g = I[i * 2 + 1], d = shape(D, I[i * 2], o, x, y, z), v = g === 5 ? Math.min(gd[5], d) : smin(gd[g], d, D[o + 4]);
    gd[g] = v; if (v < best) best = v;
  }
  let t = gd[0]; t = smin(t, gd[1], SEAM); t = smin(t, gd[2], SEAM);
  const legs = Math.min(smin(gd[0], gd[3], SEAM), smin(gd[0], gd[4], SEAM), gd[3], gd[4]);
  return Math.min(t, legs, gd[5]);
}

export const srgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function camera({ yaw = 35, pitch = 12, dist = 6.5 }, target) {
  const R = Math.PI / 180, cy = Math.cos(yaw * R), sy = Math.sin(yaw * R), cp = Math.cos(pitch * R), sp = Math.sin(pitch * R);
  const back = [sy * cp, sp, cy * cp], right = [cy, 0, -sy], up = cross(back, right);
  return { back, right, up, dist, target, eye: mad(target, back, dist) };
}
/** Screen place of a point, metres on the plane through the target. */
export function project(cam, p) { const v = sub(p, cam.eye), z = -dot(v, cam.back), s = cam.dist / z; return [dot(v, cam.right) * s, dot(v, cam.up) * s, s]; }
export const bound = (s) => (s.t === 'cone' ? [[s.a, s.r1], [s.b, s.r2]] : s.t === 'ell' ? [0, 1, 2].flatMap((i) => [[mad(s.c, s.m3[i], s.r[i]), 0], [mad(s.c, s.m3[i], -s.r[i]), 0]]) : s.t === 'box' ? [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [mad(mad(mad(s.c, s.m3[0], a * s.h[0]), s.m3[1], b * s.h[1]), s.m3[2], c * s.h[2]), 0]))) : [[s.a, s.r], [s.b, s.r]]);

/**
 * view: { cx, cy, half } the square of the target plane to draw. paint(p, weights) gives a colour.
 * Every pixel gets one ray; pixels on an edge get ss x ss more. `size` is the height; the width is size x aspect.
 */
export function render({ shapes, cam, view, size: H, aspect = 1, ss = 3, paint, floor = true, shadow = 0.3 }) {
  const W = Math.round(H * aspect), S = pack(shapes), px = (2 * view.half) / H, TILE = 16, all = Int32Array.from({ length: S.n }, (_, i) => i), soft = shapes.map((s) => (s.m === 'skin' || s.m === 'thigh' ? 0.007 : 0));
  const { D, I } = S, near = new Int32Array(S.n), w = new Float64Array(S.n), E = cam.eye, shade = floor ? contact(S, all) : null;
  const key = norm(add(add(mul(cam.right, -0.55), mul(cam.up, 0.95)), mul(cam.back, 0.6))), rim = norm(add(add(mul(cam.right, 0.8), mul(cam.up, 0.35)), mul(cam.back, -0.45))), half = norm(add(key, cam.back));
  const X0 = view.cx - view.half * (W / H), Y0 = view.cy + view.half, ray = (x, y) => norm(sub(add(add(cam.target, mul(cam.right, X0 + x * px)), mul(cam.up, Y0 - y * px)), E));
  /** What one ray sees: [r, g, b, a] with colour already in screen tone, plus which group it hit. */
  const look = (x, y, { L, n, t0, t1 }) => {
    const r = ray(x, y); let t = t0, hit = false; const tf = floor && r[1] < -1e-4 ? -E[1] / r[1] : 1e9;
    if (n) for (let i = 0; i < 90 && t < t1 && t < tf + 0.02; i++) { const d = field(S, L, n, E[0] + r[0] * t, E[1] + r[1] * t, E[2] + r[2] * t); if (d < 0.0006) { hit = true; break; } t += d * 0.92; }
    if (!hit) return [0, 0, 0, shade && tf < 1e8 ? shadow * shade(E[0] + r[0] * tf, E[2] + r[2] * tf) : 0, -1];
    const p = mad(E, r, t), e = 0.0012, f = (a, b, c) => field(S, L, n, p[0] + a * e, p[1] + b * e, p[2] + c * e), a1 = f(1, -1, -1), a2 = f(-1, -1, 1), a3 = f(-1, 1, -1), a4 = f(1, 1, 1);
    const nn = norm([a1 - a2 - a3 + a4, -a1 - a2 + a3 + a4, -a1 + a2 - a3 + a4]);
    // which shapes this point belongs to; muscles win over the plain limb under them
    let lo = 1e9, top = 0, tot = 0; for (let j = 0; j < n; j++) { w[j] = shape(D, I[L[j] * 2], L[j] * N, p[0], p[1], p[2]) + soft[L[j]]; if (w[j] < lo) { lo = w[j]; top = L[j]; } }
    const parts = []; for (let j = 0; j < n; j++) { const v = Math.exp(-(w[j] - lo) / 0.0032); if (v > 0.03) { parts.push([L[j], v]); tot += v; } }
    const { c: base, gloss = 0 } = paint(p, parts, tot, nn);
    let m = 0; for (let i = 0; i < S.n; i++) { const q = i * N; const dx = D[q] - p[0], dy = D[q + 1] - p[1], dz = D[q + 2] - p[2], far = D[q + 3] + 0.3; if (dx * dx + dy * dy + dz * dz < far * far) near[m++] = i; }
    let ao = 0, wt = 1; for (let i = 1; i <= 5; i++) { const h = 0.008 + 0.026 * i * i * 0.36, q = mad(p, nn, h); ao += Math.max(0, h - field(S, near, m, q[0], q[1], q[2])) * wt / h; wt *= 0.72; }
    ao = Math.max(0, 1 - ao * 0.42);
    const nl = Math.max(0, dot(nn, key)); let sh = 1;
    if (nl > 0) { let s = 0.012; const b = mad(p, nn, 0.004); for (let i = 0; i < 22 && s < 0.6; i++) { const q = mad(b, key, s), d = field(S, near, m, q[0], q[1], q[2]); sh = Math.min(sh, 9 * d / s); if (sh < 0.01) break; s += Math.max(0.01, d); } sh = Math.max(0, sh); sh = sh * sh * (3 - 2 * sh); }
    const face = Math.max(0, dot(nn, cam.back)), sky = 0.5 + 0.5 * nn[1], fr = (1 - face) ** 3, spec = Math.max(0, dot(nn, half)) ** 40 * gloss * sh;
    const lit = ao * (0.3 + 0.22 * sky + 0.16 * face) + 0.62 * nl * (0.25 + 0.75 * sh), edge = 0.16 * fr * Math.max(0, dot(nn, rim) + 0.35) * ao, tone = (v) => Math.min(1, v) ** (1 / 2.2);
    return [tone(base[0] * lit + edge + spec), tone(base[1] * lit * 0.985 + edge + spec), tone(base[2] * lit * 0.965 + edge + spec), 1, I[top * 2 + 1]];
  };
  const T = Math.ceil(W / TILE), tiles = [];
  for (let ty = 0; ty < Math.ceil(H / TILE); ty++) for (let tx = 0; tx < T; tx++) {
    const dir = ray((tx + 0.5) * TILE, (ty + 0.5) * TILE), tr = (TILE + 2) * px * 0.75 + 0.03, L = []; let t0 = 1e9, t1 = 0;
    for (let i = 0; i < S.n; i++) { const o = i * N, vx = D[o] - E[0], vy = D[o + 1] - E[1], vz = D[o + 2] - E[2], a = vx * dir[0] + vy * dir[1] + vz * dir[2], r = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - a * a)); if (r < D[o + 3] + tr * 1.35) { L.push(i); t0 = Math.min(t0, a - D[o + 3] - tr); t1 = Math.max(t1, a + D[o + 3] + tr); } }
    tiles.push({ L, n: L.length, t0, t1 });
  }
  const tile = (x, y) => tiles[Math.floor(y / TILE) * T + Math.floor(x / TILE)], one = new Float32Array(W * H * 5), img = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) one.set(look(x + 0.5, y + 0.5, tile(x, y)), (y * W + x) * 5);
  const rough = (o, q) => one[o + 4] !== one[q + 4] || Math.abs(one[o] - one[q]) + Math.abs(one[o + 1] - one[q + 1]) + Math.abs(one[o + 2] - one[q + 2]) > 0.14;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 5; let [r, g, b, a] = one.subarray(o, o + 4), many = 1;
    if ((x > 0 && rough(o, o - 5)) || (x < W - 1 && rough(o, o + 5)) || (y > 0 && rough(o, o - W * 5)) || (y < H - 1 && rough(o, o + W * 5))) {
      r = g = b = a = 0; many = ss * ss; const t = tile(x, y);
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const c = look(x + (i + 0.5) / ss, y + (j + 0.5) / ss, t); r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3]; }
      if (a > 0) { r /= a; g /= a; b /= a; }
    }
    const i = (y * W + x) * 4; img[i] = Math.round(255 * r); img[i + 1] = Math.round(255 * g); img[i + 2] = Math.round(255 * b); img[i + 3] = Math.round((255 * a) / many);
  }
  return img;
}
/** Soft contact shadow on the floor, worked out on a coarse grid. */
function contact(S, all) {
  const c = 0.03, memo = new Map(), n = S.n;
  const cell = (i, j) => { const id = i * 4096 + j; let v = memo.get(id); if (v === undefined) { v = 0; let w = 0.5; for (const h of [0.03, 0.07, 0.14, 0.26, 0.45]) { v += w * Math.max(0, Math.min(1, (h - Math.max(0, field(S, all, n, i * c, h, j * c))) / h)); w *= 0.62; } v = step(0, 1.05, v); memo.set(id, v); } return v; };
  return (x, z) => { if (Math.abs(x) > 4 || Math.abs(z) > 4) return 0; const u = x / c, v = z / c, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return (cell(i, j) * (1 - a) + cell(i + 1, j) * a) * (1 - b) + (cell(i, j + 1) * (1 - a) + cell(i + 1, j + 1) * a) * b; };
}
export { mix, step };
