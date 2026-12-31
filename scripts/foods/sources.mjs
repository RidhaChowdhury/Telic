/**
 * The food files of USDA FoodData Central, and how they are read. Public domain (CC0): https://fdc.nal.usda.gov/download-datasets
 *
 * One release is written down here, with the size and sha256 of each file, so that the lists come out the same on every
 * run. To take a new release: change the names, run once, look at what changed in the list, and write down the new sums.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const RELEASE = '2026-10-29';
const FROM = 'https://fdc.nal.usda.gov/fdc-datasets/';

export const FILES = {
  /** What the national food survey counts: foods as they are eaten, dishes, and household servings. */
  survey: {
    name: 'FoodData_Central_survey_food_csv_2024-10-31.zip',
    bytes: 3_325_692,
    sha256: '5ccc25ec2777a8982fbb61378a42f415316173eb11e48c9a8ba4cb19f5a4f29c',
  },
  /** SR Legacy: ingredients and cuts, raw and cooked. Its last release was in 2018. */
  legacy: {
    name: 'FoodData_Central_sr_legacy_food_csv_2018-04.zip',
    bytes: 6_074_592,
    sha256: 'b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0',
  },
  /** Foundation Foods, as JSON: the CSV of this release came without its foods and nutrients. */
  foundation: {
    name: 'FoodData_Central_foundation_food_json_2026-10-29.zip',
    bytes: 696_866,
    sha256: 'dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579',
  },
  /**
   * Packaged foods, from their makers' labels. 3 GB when unpacked, so it is only ever read as a stream. USDA's servers
   * give out two packings of it. All files in them are the same, and only the times inside the zip differ (compared
   * byte by byte in December 2026).
   */
  branded: {
    name: 'FoodData_Central_branded_food_csv_2026-10-29.zip',
    bytes: 451_954_262,
    sha256: '17f1e52ea91854d8c6c266487597bf1dd6ce63441bfe27c9e61f64e2768440c7',
    orSha256: '8083c1ee3d64d34b2ce5339bfca691b5c46cc675e51a938a64cb7c7eb9eab5e5',
  },
};

/** Why a file is not the one that was asked for, or null. */
export async function wrongWith(path, { bytes, sha256, orSha256 }) {
  const size = statSync(path).size;
  if (size !== bytes) return `it has ${size} bytes, not ${bytes}`;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const got = hash.digest('hex');
  return got === sha256 || got === orSha256 ? null : `its sha256 is ${got}, not ${sha256}`;
}

/** The path of a source in `folder`, downloaded when it is not there yet. A file that is not the right one stops the run. */
export async function source(folder, key, files = FILES) {
  const file = files[key];
  const path = join(folder, file.name);
  if (!existsSync(path)) {
    mkdirSync(folder, { recursive: true });
    const answer = await fetch(FROM + file.name);
    if (!answer.ok) throw new Error(`${file.name}: USDA answered ${answer.status}`);
    const half = `${path}.part`;
    try {
      await pipeline(Readable.fromWeb(answer.body), createWriteStream(half));
      renameSync(half, path);
    } finally {
      rmSync(half, { force: true });
    }
  }
  const wrong = await wrongWith(path, file);
  if (wrong) throw new Error(`${path} is not the file this script was written for: ${wrong}. Remove it to download it again.`);
  return path;
}

/** One file of an archive as text, piece by piece. Nothing is unpacked to the disk. */
async function* textOf(archive, name) {
  const unzip = spawn('unzip', ['-p', archive, name], { stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise((done, failed) => unzip.on('error', failed).on('close', done));
  let said = '';
  unzip.stderr.on('data', (data) => (said += data));
  unzip.stdout.setEncoding('utf8');
  yield* unzip.stdout;
  const code = await closed;
  if (code !== 0) throw new Error(`Could not read ${name} in ${archive}: ${said.trim() || `unzip ended with ${code}`}`);
}

export async function readJson(archive, name) {
  let text = '';
  for await (const part of textOf(archive, name)) text += part;
  return JSON.parse(text);
}

/** Calls `onRow` with these columns of each row, as text. A field may hold commas, quotes and line ends. */
export async function readCsv(archive, name, columns, onRow) {
  let at = null;
  const row = (fields) => {
    if (at) return onRow(...at.map((i) => fields[i]));
    at = columns.map((column) => fields.indexOf(column));
    const missing = columns.filter((_, i) => at[i] === -1);
    if (missing.length) throw new Error(`${name} in ${archive} has no column ${missing.join(', ')}`);
  };
  let rest = '';
  for await (const part of textOf(archive, `*/${name}`)) rest = eachRow(rest + part, row);
  if (rest) eachRow(`${rest}\n`, row);
}

/** Every complete row of the text. Gives back what is left after the last one. */
export function eachRow(text, onRow) {
  let begin = 0;
  let i = 0;
  let fields = [];
  while (i < text.length) {
    let value;
    if (text[i] === '"') {
      let end = text.indexOf('"', i + 1);
      while (end !== -1 && text[end + 1] === '"') end = text.indexOf('"', end + 2);
      // The next character says whether the field ends here, so it has to be there.
      if (end === -1 || end + 1 >= text.length) break;
      value = text.slice(i + 1, end).replaceAll('""', '"');
      i = end + 1;
    } else {
      const from = i;
      while (i < text.length && text[i] !== ',' && text[i] !== '\n') i += 1;
      if (i >= text.length) break;
      value = text.slice(from, i).replace(/\r$/, '');
    }
    if (text[i] === '\r') i += 1;
    if (i >= text.length) break;
    fields.push(value);
    if (text[i] === '\n') {
      onRow(fields);
      fields = [];
      begin = i + 1;
    }
    i += 1;
  }
  return text.slice(begin);
}
