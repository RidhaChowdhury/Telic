/**
 * Looks for red in a picture of a whole iPhone screen: the headline and the bars of Food day.   FOOD-037
 *   node no-red.mjs <picture.png> light|dark
 *
 * `recover` is the app's red, for a poor recovery only. The page, the ink and the tracks have almost no colour, so any strong
 * red, orange or pink counts, at any strength. Looked at is what lies between the status bar and the first food.
 * It also fails when the picture is not in the asked mode, or when nothing is drawn there, so an empty screen never passes.
 */
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** Parts of the height: from under the clock to the end of the four rows. */
const FROM = 0.07;
const TO = 0.33;
/** Fewer than this many pixels can be the edge of a letter. */
const FEW = 12;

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
  return { width, height, at: (x, y) => out.subarray(y * line + x * each, y * line + x * each + 3) };
}

const [file, mode] = process.argv.slice(2);
const { width, height, at } = pixels(file);
const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const page = light(at(3, Math.round(height * FROM)));
let red = 0;
let drawn = 0;
for (let y = Math.round(height * FROM); y < height * TO; y++)
  for (let x = 0; x < width; x++) {
    const [r, g, b] = at(x, y);
    if (Math.abs(light([r, g, b]) - page) > 100) drawn += 1;
    // Red leads by a lot, and green and blue are close to each other: red, not amber and not green.
    if (r - Math.max(g, b) > 45 && Math.abs(g - b) < 0.5 * (r - Math.min(g, b))) red += 1;
  }
const said = `${mode}, ${red} red of ${drawn} drawn pixels`;
if (page > 128 !== (mode === 'light')) throw new Error(`The screen is not ${mode}.`);
if (drawn < width) throw new Error(`Nothing is drawn where the headline and the bars should be: ${said}.`);
if (red > FEW) throw new Error(`The headline or the bars are red: ${said}.`);
console.log(said);
