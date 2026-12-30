/**
 * The Telic figure: a skeleton with two-bone IK for arms and legs, wrapped in muscle-shaped volumes.
 * Metres. y is up, the figure faces +z, its left side is +x. Everything here is original geometry.
 */
import { add, apply, at, compose, cross, dot, len, lerp, mad, mul, norm, perp, rot, sub } from './vec.mjs';

export const BONE = { thigh: 0.43, shank: 0.42, upper: 0.295, fore: 0.255, palm: 0.082, ankle: 0.085 };
export const MUSCLES = ['chest', 'front-delts', 'side-delts', 'rear-delts', 'traps', 'upper-back', 'lats', 'lower-back', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'hip-flexors', 'glutes', 'abductors', 'adductors', 'quads', 'hamstrings', 'calves', 'shins', 'neck'];
/** Groups blend within themselves; between groups the seam stays tight so an arm never melts into a leg. */
export const G = { torso: 0, armL: 1, armR: 2, legL: 3, legR: 4, kit: 5 };

/** Two bones from `a` to `c`. `pole` is the way the middle joint points. */
function ik(a, c, l1, l2, pole, warn) {
  let d = sub(c, a), L = len(d); const max = (l1 + l2) * 0.9995, min = Math.abs(l1 - l2) + 0.03;
  if (L > max + 0.004) warn(`out of reach by ${Math.round((L - max) * 1000)} mm`);
  if (L < min) warn('folded too far');
  const u = norm(d); L = Math.min(Math.max(L, min), max); const end = mad(a, u, L);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = perp(pole, u);
  return { mid: mad(mad(a, u, x), n, h), end, bend: n };
}

/** Pose -> joint positions and bone frames. */
export function skeleton(pose, warn = () => {}) {
  const J = {}, pel = { o: pose.pelvis.p, m: rot(pose.pelvis.r ?? [0, 0, 0]) }, sp = pose.spine ?? {};
  const lum = compose(pel.m, rot(sp.low ?? [0, 0, 0])), tho = compose(lum, rot(sp.up ?? [0, 0, 0]));
  J.pel = J.pelvis = pel; J.lum = { o: at(pel, [0, 0.1, -0.005]), m: lum };
  J.chest = { o: mad(J.lum.o, lum[1], 0.135), m: tho };
  J.head = { o: at(J.chest, [0, 0.385, -0.012]), m: compose(tho, rot(pose.head ?? [0, 0, 0])) };
  for (const S of ['L', 'R']) {
    const k = S === 'L' ? 1 : -1, leg = pose.legs[S]; let arm = pose.arms[S];
    if (arm.on) arm = { ...arm, hand: at(J[arm.on], arm.hand), axis: arm.axis && apply(J[arm.on].m, arm.axis) };
    // shoulder girdle: rises as the arm goes overhead, comes forward as it reaches
    const s0 = at(J.chest, [k * 0.188, 0.262, -0.012]), dir = norm(sub(arm.hand, s0)), up = dot(dir, tho[1]), fw = dot(dir, tho[2]);
    const g = arm.girdle ?? [0, 0, 0];
    const sh = at(J.chest, [k * (0.188 - 0.035 * Math.max(0, up) + g[0]), 0.262 + 0.055 * Math.max(0, up) + g[1], -0.012 + 0.03 * fw + g[2]]);
    const grip = norm(arm.axis ?? [1, 0, 0]);
    const pole = arm.elbow ?? [k * 0.4, -0.6, -0.6];
    let hd = dir, A;
    const wristOf = () => (arm.flat ? sub(arm.hand, mul(hd, BONE.palm)) : mad(arm.hand, hd, -BONE.palm));
    if (arm.point) hd = norm(arm.point);
    for (let i = 0; i < 6; i++) {
      A = ik(sh, wristOf(), BONE.upper, BONE.fore, pole, i === 5 ? (m) => warn(`${S} arm ${m}`) : () => {});
      if (!arm.point) { const f = norm(sub(A.end, A.mid)); hd = arm.flat ? f : norm(add(perp(f, grip), mul(f, 0.35))); }
    }
    const ua = norm(sub(A.mid, sh)), fa = norm(sub(A.end, A.mid));
    // the elbow folds away from its pole, so the biceps side is opposite the bend
    const uf = perp(mul(A.bend, -1), ua), ff = perp(mul(A.bend, -1), fa);
    J['arm' + S] = { k, sh, el: A.mid, wr: A.end, ua, fa, uf, us: mul(cross(ua, uf), -k), ff, fs: mul(cross(fa, ff), -k), hd, grip, hand: mad(A.end, hd, BONE.palm), flat: arm.flat, flex: Math.acos(Math.min(1, Math.max(-1, dot(ua, fa)))) };
    const hip = at(pel, [k * 0.092, 0, 0]);
    const toe0 = norm(leg.toe ?? [k * 0.2, 0, 1]), fu = perp(leg.up ?? [0, 1, 0], toe0);
    const ankle = leg.ankle ?? mad(leg.foot, fu, BONE.ankle);
    const K = ik(hip, ankle, BONE.thigh, BONE.shank, leg.knee ?? [k * 0.25, 0, 1], (m) => warn(`${S} leg ${m}`));
    const ta = norm(sub(K.mid, hip)), ca = norm(sub(K.end, K.mid)), tf = perp(K.bend, ta), cf = perp(K.bend, ca);
    J['leg' + S] = { k, hip, kn: K.mid, an: K.end, ta, ca, tf, ts: mul(cross(ta, tf), -k), cf, cs: mul(cross(ca, cf), -k), toe: toe0, up: fu, flex: Math.acos(Math.min(1, Math.max(-1, dot(ta, ca)))) };
  }
  return J;
}

/** Joints -> shapes. A shape is { t:'cone'|'ell'|'box'|'cyl', ..., g: group, k: blend, m: material }. */
export function body(J) {
  const out = [];
  const cone = (g, m, a, b, r1, r2, k = 0.016) => out.push({ t: 'cone', a, b, r1, r2, g, k, m });
  const ell = (g, m, c, M, r, k = 0.016) => out.push({ t: 'ell', c, m3: M, r, g, k, m });
  /** A muscle: thin where it starts and ends, widest at `mid`. */
  const belly = (g, m, a, b, r, { mid = 0.45, e1 = 0.5, e2 = 0.4, k = 0.018 } = {}) => { const c = lerp(a, b, mid); cone(g, m, a, c, r * e1, r, k); cone(g, m, c, b, r, r * e2, k); };
  const P = (x, y, z) => at(J.pel, [x, y, z]), C = (x, y, z) => at(J.chest, [x, y, z]), H = (x, y, z) => at(J.head, [x, y, z]), T = G.torso;
  // trunk
  ell(T, 'pelvis', P(0, 0.035, -0.004), J.pel.m, [0.158, 0.11, 0.104], 0.03);
  for (const k of [-1, 1]) cone(T, 'skin', P(k * 0.058, 0.075, 0), C(k * 0.056, 0.04, 0), 0.094, 0.097, 0.03);
  ell(T, 'skin', C(0, 0.155, -0.004), J.chest.m, [0.162, 0.205, 0.113], 0.03);
  ell(T, 'skin', C(0, 0.272, -0.022), J.chest.m, [0.17, 0.062, 0.072], 0.03);
  // neck and head
  cone(T, 'skin', C(0, 0.3, -0.03), H(0, 0.04, -0.016), 0.066, 0.057, 0.03);
  for (const k of [-1, 1]) cone(T, 'neck', C(k * 0.022, 0.305, 0.03), H(k * 0.054, 0.055, -0.014), 0.017, 0.022, 0.024);
  ell(T, 'skin', H(0, 0.13, -0.012), J.head.m, [0.076, 0.094, 0.095], 0.02);
  ell(T, 'skin', H(0, 0.07, 0.028), J.head.m, [0.058, 0.074, 0.06], 0.03);
  ell(T, 'skin', H(0, 0.022, 0.052), J.head.m, [0.036, 0.024, 0.03], 0.03);
  cone(T, 'skin', H(0, 0.108, 0.082), H(0, 0.078, 0.095), 0.009, 0.014, 0.022);
  ell(T, 'skin', H(0, 0.125, 0.068), J.head.m, [0.052, 0.014, 0.018], 0.03);
  for (const k of [-1, 1]) ell(T, 'skin', H(k * 0.077, 0.094, -0.008), J.head.m, [0.01, 0.028, 0.018], 0.008);
  ell(T, 'hair', H(0, 0.148, -0.021), J.head.m, [0.079, 0.084, 0.093], 0.004);
  for (const S of ['L', 'R']) {
    const from = out.length, a = J['arm' + S], l = J['leg' + S], k = a.k, g = G['arm' + S], q = G['leg' + S];
    const U = (d, f, s) => mad(mad(mad(a.sh, a.ua, d), a.uf, f), a.us, s), F = (d, f, s) => mad(mad(mad(a.el, a.fa, d), a.ff, f), a.fs, s);
    const Th = (d, f, s) => mad(mad(mad(l.hip, l.ta, d), l.tf, f), l.ts, s), Sh = (d, f, s) => mad(mad(mad(l.kn, l.ca, d), l.cf, f), l.cs, s);
    const chestUp = J.chest.m[1], chestF = J.chest.m[2], chestX = mul(J.chest.m[0], k), S0 = (x, y, z) => mad(mad(mad(a.sh, chestX, x), chestUp, y), chestF, z);
    // front of the trunk
    const ins = lerp(U(0.06, 0.02, 0.0), S0(-0.02, -0.015, 0.035), 0.5);
    belly(T, 'chest', C(k * 0.026, 0.25, 0.07), ins, 0.04, { e1: 0.8, e2: 0.6, k: 0.02 });
    belly(T, 'chest', C(k * 0.028, 0.205, 0.08), ins, 0.05, { mid: 0.42, e1: 0.76, e2: 0.5, k: 0.024 });
    belly(T, 'chest', C(k * 0.032, 0.163, 0.082), lerp(ins, S0(-0.02, -0.04, 0.03), 0.4), 0.047, { mid: 0.42, e1: 0.7, e2: 0.45, k: 0.024 });
    for (let i = 0; i < 4; i++) { const t = i / 3; ell(T, 'abs', lerp(P(k * 0.031, 0.04, 0.076), C(k * 0.036, 0.085, 0.09), t), t < 0.5 ? J.lum.m : J.chest.m, [0.036, 0.046, 0.024], 0.012); }
    belly(T, 'obliques', P(k * 0.112, 0.07, 0.01), C(k * 0.118, 0.07, 0.02), 0.05, { e1: 0.8, e2: 0.7, k: 0.024 });
    for (let i = 0; i < 3; i++) cone(T, 'obliques', C(k * (0.136 - i * 0.004), 0.06 + i * 0.036, 0.03 - i * 0.004), C(k * (0.104 + i * 0.006), 0.045 + i * 0.036, 0.072 - i * 0.004), 0.018, 0.012, 0.018);
    belly(T, 'hip-flexors', P(k * 0.085, 0.085, 0.058), Th(0.12, 0.05, -0.005), 0.042, { e1: 0.6, e2: 0.7, k: 0.03 });
    // back
    belly(T, 'lower-back', P(k * 0.036, 0.05, -0.074), C(k * 0.036, 0.12, -0.084), 0.037, { e1: 0.7, e2: 0.6, k: 0.02 });
    const lat = C(k * 0.132, 0.14, -0.046), li = lerp(U(0.06, -0.015, -0.015), S0(-0.03, -0.05, -0.03), 0.35);
    cone(T, 'lats', P(k * 0.055, 0.105, -0.066), lat, 0.026, 0.05, 0.024);
    cone(T, 'lats', C(k * 0.045, 0.0, -0.068), lat, 0.03, 0.05, 0.022);
    cone(T, 'lats', C(k * 0.045, 0.07, -0.08), lat, 0.034, 0.05, 0.022);
    cone(T, 'lats', C(k * 0.05, 0.13, -0.084), lat, 0.034, 0.05, 0.022);
    cone(T, 'lats', lat, li, 0.05, 0.026, 0.024);
    belly(T, 'upper-back', C(k * 0.026, 0.16, -0.09), C(k * 0.085, 0.215, -0.088), 0.034, { e1: 0.8, e2: 0.8, k: 0.02 });
    belly(T, 'upper-back', C(k * 0.075, 0.165, -0.09), S0(-0.02, 0.0, -0.045), 0.044, { e1: 0.7, e2: 0.6, k: 0.018 });
    belly(T, 'traps', C(k * 0.024, 0.365, -0.048), S0(-0.015, 0.034, -0.02), 0.035, { mid: 0.45, e1: 0.8, e2: 0.75, k: 0.03 });
    belly(T, 'traps', C(k * 0.02, 0.28, -0.086), S0(-0.03, 0.022, -0.045), 0.036, { e1: 0.8, e2: 0.6, k: 0.02 });
    belly(T, 'traps', C(k * 0.014, 0.12, -0.094), C(k * 0.075, 0.245, -0.09), 0.026, { mid: 0.6, e1: 0.5, e2: 0.8, k: 0.018 });
    // shoulder and upper arm
    cone(g, 'skin', a.sh, a.el, 0.05, 0.039, 0.02);
    belly(g, 'side-delts', S0(-0.012, 0.024, -0.002), U(0.155, 0.002, 0.022), 0.055, { mid: 0.38, e1: 0.75, e2: 0.36, k: 0.02 });
    belly(g, 'front-delts', S0(-0.045, 0.014, 0.034), U(0.145, 0.016, 0.014), 0.046, { mid: 0.42, e1: 0.7, e2: 0.36, k: 0.016 });
    belly(g, 'rear-delts', S0(-0.045, 0.012, -0.04), U(0.145, -0.014, 0.016), 0.046, { mid: 0.42, e1: 0.7, e2: 0.36, k: 0.016 });
    const fx = a.flex / Math.PI;
    belly(g, 'biceps', U(0.05, 0.018, -0.004), U(0.272, 0.016, 0), 0.036 + 0.009 * fx, { mid: 0.56 - 0.08 * fx, e1: 0.5, e2: 0.5, k: 0.013 });
    belly(g, 'triceps', U(0.03, -0.018, -0.014), U(0.26, -0.018, -0.002), 0.041, { mid: 0.42, e1: 0.6, e2: 0.5, k: 0.013 });
    belly(g, 'triceps', U(0.07, -0.014, 0.018), U(0.25, -0.018, 0.012), 0.034, { mid: 0.45, e1: 0.5, e2: 0.5, k: 0.013 });
    cone(g, 'triceps', U(0.22, -0.02, 0), a.el, 0.026, 0.03, 0.02);
    // forearm
    cone(g, 'skin', a.el, a.wr, 0.038, 0.0255, 0.022);
    belly(g, 'forearms', U(0.235, 0.008, 0.016), F(0.18, 0.006, 0.008), 0.031, { mid: 0.36, e1: 0.5, e2: 0.6, k: 0.024 });
    belly(g, 'forearms', F(-0.004, 0.002, -0.018), F(0.2, 0.002, -0.006), 0.037, { mid: 0.32, e1: 0.7, e2: 0.55, k: 0.024 });
    belly(g, 'forearms', F(0.004, -0.012, 0.006), F(0.2, -0.008, 0.003), 0.033, { mid: 0.35, e1: 0.7, e2: 0.55, k: 0.024 });
    hand(out, g, a);
    // hip, thigh
    cone(q, 'thigh', Th(0.02, 0, 0.006), l.kn, 0.088, 0.052, 0.03);
    cone(q, 'glutes', P(k * 0.064, 0.055, -0.05), Th(0.09, -0.036, 0.018), 0.08, 0.07, 0.03);
    cone(q, 'glutes', P(k * 0.056, 0.01, -0.06), Th(0.065, -0.044, -0.004), 0.072, 0.066, 0.03);
    cone(q, 'abductors', P(k * 0.104, 0.1, -0.01), Th(0.05, 0.004, 0.036), 0.048, 0.054, 0.028);
    belly(q, 'quads', Th(0.03, 0.036, 0.008), Th(0.4, 0.024, 0), 0.056, { mid: 0.42, e1: 0.75, e2: 0.5, k: 0.015 });
    belly(q, 'quads', Th(0.05, 0.008, 0.042), Th(0.4, 0.012, 0.024), 0.055, { mid: 0.46, e1: 0.7, e2: 0.5, k: 0.015 });
    belly(q, 'quads', Th(0.16, 0.02, -0.024), Th(0.42, 0.02, -0.024), 0.044, { mid: 0.68, e1: 0.5, e2: 0.7, k: 0.015 });
    belly(q, 'adductors', Th(0.0, 0.004, -0.04), Th(0.32, -0.002, -0.022), 0.058, { mid: 0.3, e1: 0.8, e2: 0.5, k: 0.022 });
    belly(q, 'hamstrings', Th(0.05, -0.034, 0.02), Th(0.4, -0.032, 0.026), 0.05, { mid: 0.45, e1: 0.7, e2: 0.42, k: 0.015 });
    belly(q, 'hamstrings', Th(0.05, -0.034, -0.02), Th(0.4, -0.032, -0.024), 0.05, { mid: 0.45, e1: 0.7, e2: 0.42, k: 0.015 });
    cone(q, 'hamstrings', Th(0.38, -0.032, 0.026), Sh(0.04, -0.028, 0.028), 0.019, 0.013, 0.02);
    cone(q, 'hamstrings', Th(0.38, -0.032, -0.024), Sh(0.04, -0.028, -0.026), 0.019, 0.013, 0.02);
    const nf = norm(add(l.tf, l.cf));
    cone(q, 'skin', mad(l.kn, nf, 0.022), mad(mad(l.kn, nf, 0.026), l.ca, 0.02), 0.034, 0.03, 0.03);
    // lower leg
    cone(q, 'skin', l.kn, l.an, 0.05, 0.032, 0.024);
    belly(q, 'calves', Sh(0.0, -0.024, -0.022), Sh(0.25, -0.02, -0.01), 0.046, { mid: 0.42, e1: 0.8, e2: 0.6, k: 0.026 });
    belly(q, 'calves', Sh(0.0, -0.022, 0.024), Sh(0.235, -0.018, 0.012), 0.043, { mid: 0.4, e1: 0.8, e2: 0.6, k: 0.026 });
    belly(q, 'calves', Sh(0.13, -0.012, 0), Sh(0.385, -0.024, 0), 0.04, { mid: 0.3, e1: 0.9, e2: 0.42, k: 0.03 });
    belly(q, 'shins', Sh(0.02, 0.008, 0.016), Sh(0.34, 0.006, 0.004), 0.036, { mid: 0.32, e1: 0.85, e2: 0.7, k: 0.03 });
    foot(out, q, l);
    for (let i = from; i < out.length; i++) out[i].side = S;
  }
  return out;
}

function hand(out, g, a) {
  const c = (p, q, r1, r2, k = 0.007) => out.push({ t: 'cone', a: p, b: q, r1, r2, g, k, m: 'skin' });
  const h = a.hand, x = a.grip;
  if (a.flat) { // open palm, fingers along `hd`, palm facing away from `flat`
    const n = perp(a.flat, a.hd), s = cross(a.hd, n), W = (d, u, v) => mad(mad(mad(a.wr, a.hd, d), n, u), s, v);
    for (const v of [-0.02, 0.02]) c(W(0.012, 0, v * 0.7), W(0.075, 0, v), 0.021, 0.018, 0.016);
    [-0.033, -0.011, 0.011, 0.033].forEach((v, i) => { const L = [0.05, 0.066, 0.07, 0.058][i]; c(W(0.08, 0, v), W(0.08 + L, 0.003, v * 1.12), 0.0105, 0.0085); });
    const t = -a.k * 1; c(W(0.03, 0, 0.028 * t), W(0.085, 0.004, 0.066 * t), 0.014, 0.0105, 0.012);
    return;
  }
  // fist around a bar that runs along `x` through `h`
  const u = norm(cross(x, a.hd)), palm = dot(u, a.ff) > 0 ? u : mul(u, -1); // fingers close on the palm side
  const W = (v, along, over) => mad(mad(mad(h, x, v), a.hd, along), palm, over);
  c(a.wr, W(0, -0.036, -0.014), 0.024, 0.026, 0.02);
  for (const v of [-0.024, 0.024]) c(W(v * 0.8, -0.045, -0.018), W(v, 0.006, -0.03), 0.02, 0.0165, 0.014);
  for (const v of [-0.033, -0.011, 0.011, 0.033]) { c(W(v, 0.008, -0.03), W(v, 0.036, -0.004), 0.0135, 0.0125); c(W(v, 0.036, -0.004), W(v, 0.018, 0.027), 0.0125, 0.0115); c(W(v, 0.018, 0.027), W(v, -0.008, 0.026), 0.0115, 0.0105); }
  const t = dot(x, a.us) * -1 >= 0 ? 1 : -1; // thumb sits toward the body side of the grip
  c(W(0.03 * t, -0.035, -0.004), W(0.042 * t, -0.022, 0.024), 0.0155, 0.013, 0.01); c(W(0.042 * t, -0.022, 0.024), W(0.02 * t, 0.006, 0.037), 0.013, 0.0105);
}

function foot(out, g, l) {
  const s = cross(l.up, l.toe), W = (f, u, v) => mad(mad(mad(l.an, l.toe, f), l.up, u), s, v), M = [s, l.up, l.toe];
  const c = (m, p, q, r1, r2, k = 0.014) => out.push({ t: 'cone', a: p, b: q, r1, r2, g, k, m });
  c('sock', mad(l.an, l.ca, -0.05), W(-0.005, -0.012, 0), 0.034, 0.038, 0.006);
  c('shoe', W(-0.028, -0.036, 0), W(0.03, -0.026, 0), 0.037, 0.038, 0.02);
  c('shoe', W(0.0, -0.022, 0), W(0.105, -0.046, 0), 0.037, 0.03, 0.02);
  c('shoe', W(0.09, -0.05, 0.012), W(0.158, -0.056, 0.006), 0.033, 0.022, 0.02);
  c('shoe', W(0.09, -0.05, -0.014), W(0.145, -0.056, -0.012), 0.031, 0.022, 0.02);
  out.push({ t: 'box', c: W(0.056, -0.073, 0), m3: M, h: [0.037, 0.012, 0.121], r: 0.012, g, k: 0.004, m: 'sole' });
}
