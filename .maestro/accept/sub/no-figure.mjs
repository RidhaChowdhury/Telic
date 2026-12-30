/**
 * [AVA-001] Looks at the top of You in a picture that you.yml took, of a whole iPhone 17 screen.
 *   node no-figure.mjs <name of the picture>
 *
 * Below the title stand the goal, the sports and sign-in: lines of text and one button, each close to the one before. The
 * figure of a later release is drawn there 370 points high. So no block may be as high as half of it, and no empty band
 * either. A band is empty when every pixel of it has the colour of the page. A figure that VoiceOver cannot see, which the
 * flow would miss, is still found here.
 */
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** The iPhone 17's width, what its status bar takes, and the margins of a page, in points. */
const WIDTH = 402;
const STATUS_BAR = 62;
const MARGIN = 8;
/** The title is the first block. Then the goal, the sports, and the button to sign in. */
const BLOCKS = 4;
const HIGHEST = 185;
/** Of 255: less is the grain of a picture. */
const SEEN = 6;

/** For each row of pixels: whether anything stands on it, from margin to margin. */
function rows(png) {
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
  const channels = { 2: 3, 6: 4 }[head[9]];
  const bytes = head[8] / 8;
  if (![1, 2].includes(bytes) || !channels || head[12] !== 0) throw new Error('A kind of PNG this cannot read.');
  const raw = inflateSync(Buffer.concat(parts));
  const step = channels * bytes;
  const line = width * step;
  const scale = width / WIDTH;
  const margin = Math.round(MARGIN * scale);
  const out = [];
  let page = null;
  let above = new Uint8Array(line);
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(line);
    const from = y * (line + 1);
    for (let x = 0; x < line; x++) {
      const left = x >= step ? row[x - step] : 0;
      const up = above[x];
      const corner = x >= step ? above[x - step] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      row[x] = raw[from + 1 + x] + [0, left, up, (left + up) >> 1, paeth][raw[from]];
    }
    above = row;
    if (y < STATUS_BAR * scale) continue;
    // The margin beside the title is page.
    page ??= [0, 1, 2].map((c) => row[margin * step + c * bytes]);
    let seen = false;
    for (let x = margin; x < width - margin && !seen; x++)
      seen = page.some((colour, c) => Math.abs(row[x * step + c * bytes] - colour) > SEEN);
    out.push(seen);
  }
  return { out, scale };
}

/** What is wrong with the picture, or nothing. */
export function faults(png) {
  const { out, scale } = rows(png);
  // Stretches of rows that are all empty or all not. What is under 8 points apart, such as two lines of text, is one block.
  const bands = [];
  for (const seen of out) {
    const last = bands.at(-1);
    if (last?.seen === seen) last.rows++;
    else bands.push({ seen, rows: 1 });
  }
  let blocks = 0;
  for (const [i, { seen, rows: high }] of bands.entries()) {
    const points = high / scale;
    if (points > HIGHEST)
      return [
        `after ${blocks} blocks of text there is ${seen ? 'something' : 'an empty band'} ${Math.round(points)} points high, and nothing may be over ${HIGHEST}`,
      ];
    const next = bands[i + 1];
    if (seen && next && next.rows / scale >= 8) blocks++;
    if (blocks === BLOCKS) return [];
  }
  return [`only ${blocks} blocks stand on the page, and there are at least ${BLOCKS}`];
}

const name = process.argv[2];
// Maestro saves from where it was started, or beside the flows.
const file = ['screens', '.maestro/screens', '.maestro/accept/screens'].map((d) => `${d}/${name}`).find((f) => existsSync(f));
const wrong = file ? faults(readFileSync(file)) : ['there is no such picture'];
console.log(wrong.length ? `::error::${name}: ${wrong.join(', ')}` : `${name}: no figure, and no gap for one.`);
process.exit(wrong.length ? 1 : 0);
