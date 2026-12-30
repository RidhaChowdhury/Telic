/**
 * Measures the + in a picture of the tab bar, for LOG-012. The picture is a whole iPhone screen with Today picked and
 * nothing running.
 *   node .maestro/accept/sub/disc.mjs <picture.png> <size of the disc in points> light|dark
 *
 * The disc must be round, as large as asked, in the middle of the screen and level with the Today icon, each to half a
 * point. In light it is darker than the bar, in dark it is lighter. A touching pixel counts from half its colour on.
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

/** @returns {string[]} what is wrong, empty when all is well */
export function faults({ width, height, light }, size, theme, free = FREE) {
  const scale = width / WIDTH;
  const px = (points) => Math.round(points * scale);
  const top = height / scale - free - BAR;
  const middle = top + MIDDLE;

  // Between Progress and the +, low in the bar, there is nothing. Beside the plus, 14 to its right, there is only disc.
  const bar = light(px(160), px(top + 45));
  const start = [px(WIDTH / 2 + 14), px(middle)];
  const disc = light(...start);
  if (Math.abs(disc - bar) < 40) return ['there is no disc in the middle of the bar'];
  const out = [];
  if (disc < bar !== (theme === 'light')) out.push(`the disc is ${disc < bar ? 'darker' : 'lighter'} than the bar in ${theme}`);
  const inked = (x, y) => x >= 0 && y >= 0 && x < width && y < height && Math.abs(light(x, y) - bar) > Math.abs(disc - bar) / 2;

  // Everything that hangs together with that point. The ring of bar colour round the disc keeps the page out.
  const seen = new Set();
  const found = [];
  const next = [start];
  while (next.length) {
    const [x, y] = next.pop();
    const key = y * width + x;
    if (seen.has(key) || !inked(x, y)) continue;
    seen.add(key);
    found.push([x, y]);
    next.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const plus = box(found, scale);
  const say = (n) => n.toFixed(1);
  if (Math.abs(plus.width - size) > NEAR || Math.abs(plus.height - size) > NEAR)
    out.push(`the disc is ${say(plus.width)} by ${say(plus.height)} points, not ${size}`);
  // A circle fills 79% of its box, less the plus. A rounded square fills over 90%.
  const full = found.length / scale ** 2 / (plus.width * plus.height);
  if (full > 0.82) out.push('it is not round');
  if (Math.abs(plus.x - WIDTH / 2) > NEAR) out.push(`its middle is ${say(plus.x)} points from the left, not ${WIDTH / 2}`);

  const icon = [];
  for (let y = px(top + 3); y < px(top + 28); y++) for (let x = px(20); x < px(62); x++) if (inked(x, y)) icon.push([x, y]);
  if (!icon.length) return [...out, 'there is no icon for Today'];
  const today = box(icon, scale);
  if (Math.abs(today.height - 20) > 3) out.push(`the icon for Today is ${say(today.height)} points high, not about 20`);
  if (Math.abs(plus.y - today.y) > NEAR)
    out.push(
      `its middle is ${say(Math.abs(plus.y - today.y))} points ${plus.y > today.y ? 'under' : 'over'} the middle of the icons`,
    );
  return out;
}

const [file, size, theme, free] = process.argv.slice(2);
const wrong = faults(pixels(file), Number(size), theme, free === undefined ? FREE : Number(free));
for (const w of wrong) console.log(w);
if (!wrong.length) console.log(`A disc of ${size} points, in the middle and level with the icons.`);
process.exit(wrong.length ? 1 : 0);
