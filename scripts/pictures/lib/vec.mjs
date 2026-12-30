/** Small vector and matrix helpers. Vectors are [x, y, z]. Matrices are three column vectors [X, Y, Z]. */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The part of `a` at right angles to unit `n`, normalised; `fall` when they are parallel. */
export const perp = (a, n, fall = [0, 0, 1]) => { const v = mad(a, n, -dot(a, n)); return len(v) > 1e-4 ? norm(v) : perp(fall, n, [1, 0.01, 0]); };
const R = Math.PI / 180;
/** Rotation from [pitch, yaw, roll] in degrees. Pitch + leans forward, yaw + turns to the figure's left, roll + leans to the figure's right. */
export function rot([p = 0, y = 0, r = 0]) {
  const cp = Math.cos(p * R), sp = Math.sin(p * R), cy = Math.cos(y * R), sy = Math.sin(y * R), cr = Math.cos(r * R), sr = Math.sin(r * R);
  const about = (v) => { // Ry * Rx * Rz
    const a = [v[0] * cr - v[1] * sr, v[0] * sr + v[1] * cr, v[2]];
    const b = [a[0], a[1] * cp - a[2] * sp, a[1] * sp + a[2] * cp];
    return [b[0] * cy + b[2] * sy, b[1], -b[0] * sy + b[2] * cy];
  };
  return [about([1, 0, 0]), about([0, 1, 0]), about([0, 0, 1])];
}
export const apply = (M, v) => [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]];
export const compose = (A, B) => [apply(A, B[0]), apply(A, B[1]), apply(A, B[2])];
/** A point given in a frame { o, m }. */
export const at = (F, v) => add(F.o, apply(F.m, v));
