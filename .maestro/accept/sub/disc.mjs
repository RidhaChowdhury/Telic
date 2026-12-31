/**
 * Measures the + in a picture of a whole iPhone 17 screen. docs/specs/addbutton.md has the numbers.
 *   node disc.mjs <picture.png> rest <size of the disc> light|dark [contrast] [than=<picture.png>]    LOG-012
 *   node disc.mjs <picture.png> ring|no-ring                                                          LOG-013
 *
 * rest: Today is picked and nothing is running. The disc is round, as large as asked, in the middle of the screen and
 * level with the Today icon. The plus is on it. The bar's top line stops 3 points before the disc. With contrast that is 4,
 * the line is as strong as muted text, and the names of the tabs are ink. With than, the plus is longer than in that picture.
 * ring: an ink ring goes round the disc, 57 points across, with bar colour on both sides. Only the part of it inside the bar
 * is looked at, because the page behind the rest may be any colour. no-ring: there is only bar.
 *
 * Everything is right to half a point. A touching pixel counts from half its colour on.
 */
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** docs/specs/addbutton.md: a bar of 49, with the middle of the icons and of the disc 16 under its top. */
const BAR = 49;
const MIDDLE = 16;
/** The iPhone 17's width, and what it keeps free under the bar. */
const WIDTH = 402;
const FREE = 34;
const NEAR = 0.5;
const say = (n) => n.toFixed(1);

function pixels(file) {
  const png = readFileSync(file);
  const parts = [];
  let head = null;
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const kind = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') head = data;
    if (kind === 'IDAT') parts.push(data);
    at += length + 12;
  }
  const [width, height] = [head.readUInt32BE(0), head.readUInt32BE(4)];
  const each = { 2: 3, 6: 4 }[head[9]];
  if (head[8] !== 8 || !each || head[12] !== 0) throw new Error('Only plain PNG pictures with 8 bits a colour.');
  const raw = inflateSync(Buffer.concat(parts));
  const line = width * each;
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) {
    const how = raw[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const at = y * line + x;
      const left = x >= each ? out[at - each] : 0;
      const up = y ? out[at - line] : 0;
      const corner = y && x >= each ? out[at - line - each] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      out[at] = raw[y * (line + 1) + 1 + x] + [0, left, up, (left + up) >> 1, paeth][how];
    }
  }
  /** How light one pixel is, 0 to 255. */
  const light = (x, y) => {
    const at = y * line + x * each;
    return 0.2126 * out[at] + 0.7152 * out[at + 1] + 0.0722 * out[at + 2];
  };
  return { width, height, light };
}

/** The box round some pixels, in points: its size and its middle. */
function box(found, scale) {
  const xs = found.map(([x]) => x);
  const ys = found.map(([, y]) => y);
  const [left, right] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)) + 1];
  const [top, bottom] = [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b)) + 1];
  return {
    width: (right - left) / scale,
    height: (bottom - top) / scale,
    x: (left + right) / 2 / scale,
    y: (top + bottom) / 2 / scale,
  };
}

/** What both kinds of picture need: where the bar is, and how far a point's colour is from the bar (0) to the disc (1). */
function look({ width, height, light }) {
  const scale = width / WIDTH;
  const px = (points) => Math.round(points * scale);
  /** The pixel that holds a point. */
  const on = (points) => Math.floor(points * scale);
  const top = height / scale - FREE - BAR;
  // Between Progress and the +, low in the bar, there is nothing. Beside the plus, 14 to its right, there is only disc.
  const bar = light(px(160), px(top + 45));
  const disc = light(px(WIDTH / 2 + 14), px(top + MIDDLE));
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const depth = (x, y) => (inside(x, y) ? Math.abs(light(x, y) - bar) / Math.abs(disc - bar) : 0);
  return { scale, px, on, top, middle: top + MIDDLE, depth, dark: disc < bar, missing: Math.abs(disc - bar) < 40 };
}

/** Every pixel that hangs together with the first one. */
function together(start, belongs, width) {
  const seen = new Set();
  const found = [];
  const next = [start];
  while (next.length) {
    const [x, y] = next.pop();
    const key = y * width + x;
    if (seen.has(key) || !belongs(x, y)) continue;
    seen.add(key);
    found.push([x, y]);
    next.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return found;
}

/** The plus: arms of 16 with a line of 2.25, or 18 and 2.5 on the large disc. The round ends may be part of that or come on top. */
function plusFaults({ depth, px, scale }, disc, size, width) {
  const [arm, line] = size > 48 ? [18, 2.5] : [16, 2.25];
  const [cx, cy] = [px(disc.x), px(disc.y)];
  const near = size / 2 - 1;
  const bare = (x, y) => depth(x, y) < 0.5 && Math.hypot(x / scale - disc.x, y / scale - disc.y) < near;
  if (!bare(cx, cy)) return { out: ['there is no plus on the disc'], length: 0 };
  const plus = box(together([cx, cy], bare, width), scale);
  const out = [];
  for (const [name, long] of [
    ['across', plus.width],
    ['down', plus.height],
  ])
    if (long < arm - NEAR || long > arm + line + NEAR) out.push(`the plus is ${say(long)} points ${name}, not ${arm}`);
  if (Math.abs(plus.x - disc.x) > NEAR || Math.abs(plus.y - disc.y) > NEAR) out.push('the plus is not in the middle of the disc');
  // How thick each arm is, 5 points from the middle.
  for (const [dx, dy] of [
    [5, 0],
    [-5, 0],
    [0, 5],
    [0, -5],
  ]) {
    let thick = 0;
    for (let i = -px(4); i <= px(4); i++) thick += Math.max(0, 1 - depth(cx + px(dx) + (dx ? 0 : i), cy + px(dy) + (dy ? 0 : i)));
    if (Math.abs(thick / scale - line) > 0.75) out.push(`an arm of the plus is ${say(thick / scale)} points thick, not ${line}`);
  }
  return { out, length: plus.width };
}

/** The bar's top line, which stops at a ring of bar colour round the disc. */
function lineFaults({ depth, px, on, top }, disc, size, contrast) {
  const row = px(top) + 1;
  const strong = depth(px(150), row);
  if (strong < 0.05) return ['the bar has no line on top'];
  const out = [];
  if (contrast && strong < 0.45) out.push('the line on top of the bar is not stronger with more contrast');
  if (!contrast && strong > 0.45) out.push('the line on top of the bar is too strong');
  const ring = contrast ? 4 : 3;
  // Half a point down the line, that ring is this far to the left and right of the middle.
  const high = disc.y - top - 0.5;
  const want = Math.sqrt((size / 2 + ring) ** 2 - high ** 2);
  const edge = Math.sqrt((size / 2) ** 2 - high ** 2);
  for (const [side, way] of [
    ['left', -1],
    ['right', 1],
  ]) {
    let far = edge + 0.7;
    while (far < 40 && depth(on(disc.x + way * far), row) < strong / 2) far += 0.1;
    if (Math.abs(far - want) > 0.6)
      out.push(`on the ${side} the line stops ${say(far - edge)} points from the disc, not ${say(want - edge)}`);
  }
  return out;
}

/** @returns {string[]} what is wrong, empty when all is well */
export function faults(picture, size, theme, { contrast = false, than } = {}) {
  const seen = look(picture);
  const { scale, px, top, middle, depth } = seen;
  if (seen.missing) return ['there is no disc in the middle of the bar'];
  const out = [];
  if (seen.dark !== (theme === 'light')) out.push(`the disc is ${seen.dark ? 'darker' : 'lighter'} than the bar in ${theme}`);
  const inked = (x, y) => depth(x, y) > 0.5;

  // The ring of bar colour round the disc keeps the page out.
  const found = together([px(WIDTH / 2 + 14), px(middle)], inked, picture.width);
  const disc = box(found, scale);
  if (Math.abs(disc.width - size) > NEAR || Math.abs(disc.height - size) > NEAR)
    return [...out, `the disc is ${say(disc.width)} by ${say(disc.height)} points, not ${size}`];
  // A circle fills 79% of its box, less the plus. A rounded square fills over 90%.
  const full = found.length / scale ** 2 / (disc.width * disc.height);
  if (full > 0.82 || full < 0.7) out.push('it is not round');
  if (Math.abs(disc.x - WIDTH / 2) > NEAR) out.push(`its middle is ${say(disc.x)} points from the left, not ${WIDTH / 2}`);

  const plus = plusFaults(seen, disc, size, picture.width);
  out.push(...plus.out, ...lineFaults(seen, disc, size, contrast));
  if (than) {
    const before = plusFaults(look(than), { x: WIDTH / 2, y: middle }, 48, than.width).length;
    if (plus.length - before < 1)
      out.push(`the plus is ${say(plus.length)} points, no longer than the ${say(before)} at the usual text size`);
  }

  const icon = [];
  for (let y = px(top + 3); y < px(top + 28); y++) for (let x = px(20); x < px(62); x++) if (inked(x, y)) icon.push([x, y]);
  if (!icon.length) return [...out, 'there is no icon for Today'];
  const today = box(icon, scale);
  if (Math.abs(today.height - 20) > 3) out.push(`the icon for Today is ${say(today.height)} points high, not about 20`);
  if (Math.abs(disc.y - today.y) > NEAR)
    out.push(
      `its middle is ${say(Math.abs(disc.y - today.y))} points ${disc.y > today.y ? 'under' : 'over'} the middle of the icons`,
    );

  if (contrast) {
    let name = 0;
    for (let y = px(top + 29); y < px(top + 42); y++) for (let x = px(98); x < px(143); x++) name = Math.max(name, depth(x, y));
    if (name < 0.85) out.push('the name of a tab that is not picked is not ink with more contrast');
  }
  return out;
}

/** @returns {string[]} what is wrong with the ring of a running workout or session, or with there being one */
export function ringFaults(picture, wanted) {
  const seen = look(picture);
  if (seen.missing) return ['there is no disc in the middle of the bar'];
  const { on, middle, depth } = seen;
  let [ink, all, gap, outside, any] = [0, 0, 0, 0, 0];
  for (let degrees = 0; degrees < 360; degrees += 5) {
    const [x, y] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    if (y * 31 < -13) continue; // over the bar's top line
    const at = (r) => depth(on(WIDTH / 2 + x * r), on(middle + y * r));
    const most = (from, to) => {
      let m = 0;
      for (let r = from; r <= to; r += 0.25) m = Math.max(m, at(r));
      return m;
    };
    all++;
    if (most(27.25, 28.25) > 0.85) ink++;
    if (at(25.5) > 0.5) gap++;
    if (at(30.5) > 0.5) outside++;
    if (most(25.5, 31) > 0.3) any++;
  }
  if (!wanted) return any ? ['there is something round the disc, and nothing is running'] : [];
  const out = [];
  if (ink < all) out.push(`there is no ink ring 57 points across round the disc (${ink} of ${all} places have ink)`);
  if (gap) out.push('there is no bar colour between the disc and the ring');
  if (outside) out.push('the ring is too thick, or something touches it');
  return out;
}

const [file, what, ...rest] = process.argv.slice(2);
const than = rest.find((r) => r.startsWith('than='))?.slice(5);
const wrong =
  what === 'rest'
    ? faults(pixels(file), Number(rest[0]), rest[1], { contrast: rest.includes('contrast'), than: than && pixels(than) })
    : ringFaults(pixels(file), what === 'ring');
for (const w of wrong) console.log(w);
if (!wrong.length)
  console.log(
    what === 'rest'
      ? `A disc of ${rest[0]} points with its plus, in the middle and level with the icons.`
      : `As it should be: ${what}.`,
  );
process.exit(wrong.length ? 1 : 0);
