/**
 * Downloads the RepDB free exercise set (data and pictures) at install time.
 *
 * The licence lets Telic ship these inside the app with a credit line, but not
 * republish them, and this repository is public. So nothing downloaded here is
 * ever committed: see .gitignore. Runs from `postinstall`, on EAS and GitHub too.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMIT = '240f80216db18050f19d9cd8402ca126476d2b96';
const EXPECTED = { exercises: 708, pictures: 1231 };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DATA = path.join(ROOT, 'src', 'generated');
const OUT_PICTURES = path.join(ROOT, 'assets', 'repdb');
/** Our own drawings. RepDB's pictures used to be unpacked here. */
const OURS = path.join(ROOT, 'assets', 'exercises');
const STAMP = path.join(OUT_DATA, 'exercises.stamp');
const CACHE = path.join(os.homedir(), '.cache', 'telic-repdb', COMMIT);
const VERSION = createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex').slice(0, 16);

const LEGS = new Set(['gluteus_maximus', 'gluteus_medius', 'quadriceps', 'hamstrings', 'gastrocnemius', 'soleus', 'adductors', 'abductors']);
/** Mobility work is slice 4; the picker shows things you load and count. */
const CATEGORIES = new Set(['strength', 'olympic', 'plyometrics']);

function liftType(e) {
  if (e.mechanic === 'isolation') return 'isolation';
  return e.equipment === 'barbell' || e.id.startsWith('weighted-') ? 'compound' : 'two-muscle';
}

async function source() {
  if (fs.existsSync(path.join(CACHE, 'ok'))) return CACHE;
  fs.rmSync(CACHE, { recursive: true, force: true });
  fs.mkdirSync(CACHE, { recursive: true });
  const url = `https://codeload.github.com/RepDB/exercise-dataset/tar.gz/${COMMIT}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.writeFileSync(path.join(CACHE, 'set.tgz'), Buffer.from(await res.arrayBuffer()));
      break;
    } catch (error) {
      if (attempt === 4) throw new Error(`Could not download the exercise set: ${error.message}`);
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
  // Relative name with cwd: GNU tar on Windows reads "C:" as a host name.
  execFileSync('tar', ['-xzf', 'set.tgz', '--strip-components=1'], { cwd: CACHE, stdio: 'inherit' });
  fs.rmSync(path.join(CACHE, 'set.tgz'));
  fs.writeFileSync(path.join(CACHE, 'ok'), COMMIT);
  return CACHE;
}

function findJson(dir) {
  for (const p of ['exercises.json', 'data/exercises.json', 'dataset/exercises.json']) {
    if (fs.existsSync(path.join(dir, p))) return path.join(dir, p);
  }
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    if (path.basename(String(f)) === 'exercises.json') return path.join(dir, String(f));
  }
  throw new Error('exercises.json is missing from the exercise set');
}

async function main() {
  if (fs.existsSync(STAMP) && fs.readFileSync(STAMP, 'utf8') === VERSION) return;
  const dir = await source();
  const all = JSON.parse(fs.readFileSync(findJson(dir), 'utf8')).exercises;
  if (all.length !== EXPECTED.exercises) throw new Error(`Expected ${EXPECTED.exercises} exercises, got ${all.length}`);
  const pictureDir = path.join(dir, 'images', 'flat');
  const pictures = fs.readdirSync(pictureDir).filter((f) => f.endsWith('.webp'));
  if (pictures.length !== EXPECTED.pictures) throw new Error(`Expected ${EXPECTED.pictures} pictures, got ${pictures.length}`);

  const lifts = all
    .filter((e) => CATEGORIES.has(e.category))
    .map((e) => ({
      id: e.id,
      name: e.name_en,
      liftType: liftType(e),
      equipment: e.is_bodyweight && !e.id.startsWith('weighted-') ? 'bodyweight' : (e.equipment ?? 'bodyweight'),
      lowerBody: e.primary_muscles.some((m) => LEGS.has(m)),
      primaryMuscles: e.primary_muscles,
      secondaryMuscles: e.secondary_muscles ?? [],
      instructions: e.instructions_en ?? [],
      poses: ['start', 'peak', 'main'].filter((k) => pictures.includes(`${e.id}-${k}.webp`)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const bare = lifts.filter((l) => l.poses.length === 0 || l.primaryMuscles.length === 0);
  if (bare.length) throw new Error(`Lifts without a picture or muscles: ${bare.map((l) => l.id).join(', ')}`);

  // Clear out copies an older version of this script left where our own drawings go now.
  for (const f of pictures) {
    const old = path.join(OURS, f);
    if (fs.existsSync(old) && fs.readFileSync(old).equals(fs.readFileSync(path.join(pictureDir, f)))) fs.rmSync(old);
  }

  fs.rmSync(OUT_PICTURES, { recursive: true, force: true });
  fs.mkdirSync(OUT_PICTURES, { recursive: true });
  fs.mkdirSync(OUT_DATA, { recursive: true });
  for (const l of lifts) {
    for (const k of l.poses) fs.copyFileSync(path.join(pictureDir, `${l.id}-${k}.webp`), path.join(OUT_PICTURES, `${l.id}-${k}.webp`));
  }
  fs.writeFileSync(path.join(OUT_DATA, 'exercises.json'), JSON.stringify(lifts));
  const rows = lifts.map(
    (l) => `  ${JSON.stringify(l.id)}: [${l.poses.map((k) => `require('../../assets/repdb/${l.id}-${k}.webp')`).join(', ')}],`,
  );
  fs.writeFileSync(
    path.join(OUT_DATA, 'exerciseImages.ts'),
    `/* Generated by scripts/fetch-exercises.mjs. Never commit: see that file. */\nexport const EXERCISE_IMAGES: Readonly<Record<string, readonly number[]>> = {\n${rows.join('\n')}\n};\n`,
  );
  fs.writeFileSync(STAMP, VERSION);
  console.log(`Exercise set ready: ${lifts.length} lifts.`);
}

await main();
