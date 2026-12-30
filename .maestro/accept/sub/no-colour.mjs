/**
 * [REC-014] Looks for colour in the pictures that recovery-at.yml took.
 *   node no-colour.mjs light|dark
 *
 * Every tone of Recovery on the canvas is a warm grey: its red, green and blue are at most 15 apart (docs/DESIGN_SYSTEM.md,
 * section 2). The red of `recover` is over 100 apart. So 40 is colour, whatever its name. The status bar is left out: its
 * battery can be green.
 */
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const COLOUR = 40;
/** The iPhone 17's width and what its status bar takes, in points. */
const WIDTH = 402;
const STATUS_BAR = 62;
/** Fewer are the edge of a picture, not something a person sees. */
const PIXELS = 20;

/** Calls `each(x, y, red, green, blue)` for every pixel of a PNG. */
function read(png, each) {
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
    // The first byte of a colour is its large half, so it is enough for 16 bits too.
    for (let x = 0; x < width; x++) each(x, y, row[x * step], row[x * step + bytes], row[x * step + 2 * bytes]);
    above = row;
  }
}

/** What is wrong with one picture, or nothing. */
function faults(file, look) {
  const png = readFileSync(file);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const top = Math.round((STATUS_BAR * width) / WIDTH);
  let coloured = 0;
  let strongest = null;
  let background = 0;
  let text = 0;
  read(png, (x, y, red, green, blue) => {
    if (y < top) return;
    const apart = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (apart > COLOUR) coloured++;
    if (!strongest || apart > strongest.apart) strongest = { apart, x, y, red, green, blue };
    const light = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    if (look === 'dark' ? light < 40 : light > 220) background++;
    if (look === 'dark' ? light > 200 : light < 50) text++;
  });
  const all = width * (height - top);
  const out = [];
  if (background < all / 2) out.push(`it is not a ${look} page`);
  if (text < all / 500) out.push('there is hardly anything on it');
  if (coloured > PIXELS) {
    const { x, y, red, green, blue } = strongest;
    out.push(`${coloured} pixels have colour, the strongest rgb(${red}, ${green}, ${blue}) at ${x}, ${y}`);
  }
  return out;
}

const look = process.argv[2];
if (!['light', 'dark'].includes(look)) throw new Error('Say light or dark.');
let failed = false;
for (const score of [44, 45, 75])
  for (const part of ['top', 'rest']) {
    const name = `rec-014-${look}-${score}-${part}.png`;
    // Maestro saves from where it was started, or beside the flows.
    const file = ['screens', '.maestro/screens', '.maestro/accept/screens'].map((d) => `${d}/${name}`).find((f) => existsSync(f));
    const wrong = file ? faults(file, look) : ['there is no such picture'];
    console.log(`${wrong.length ? '::error::' : ''}${name}: ${wrong.join(', ') || 'no colour'}`);
    if (wrong.length) failed = true;
  }
process.exit(failed ? 1 : 0);
