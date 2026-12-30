import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { compileFunction } from 'node:vm';

import ts from 'typescript';

/**
 * Pictures of lifts, for LIFT-020 and LIFT-021. What the names mean is in docs/specs/pictures.md:
 *
 *   assets/exercises/manifest.json      { [id]: { poses, thumb, approved, main, also } }, and `kit-*` for equipment
 *   assets/exercises/<id>-start.webp    also -end.webp for a lift with two poses, and -thumb.webp, the small one for lists
 *
 * src/data/exercises/images.ts gives a screen its picture:
 *
 *   exerciseImages(exerciseId, equipment)  the start, and the finish if there is one, in that order
 *   exerciseThumb(exerciseId, equipment)   the small one
 *
 * The id is undefined for an old lift that is only known by its name. The equipment may be left out for a lift of the
 * library, which knows it.
 */
export interface Pictures {
  exerciseImages(exerciseId: string | undefined, equipment?: string): readonly string[];
  exerciseThumb(exerciseId: string | undefined, equipment?: string): string;
}

/** The real app. */
export const APP = resolve(__dirname, '../../..');
const OURS = 'assets/exercises';
const installed = createRequire(join(APP, 'package.json'));

export interface Lift {
  readonly id: string;
  readonly equipment: string;
  readonly primaryMuscles: readonly string[];
  readonly secondaryMuscles: readonly string[];
}
export const library = (): Lift[] => JSON.parse(readFileSync(join(APP, 'src/generated/exercises.json'), 'utf8'));

interface Drawn {
  poses: string[];
  thumb: string;
  approved?: boolean;
  main?: readonly string[];
  also?: readonly string[];
}
export function drawn(app = APP): Record<string, Drawn> {
  const file = join(app, OURS, 'manifest.json');
  if (!existsSync(file))
    throw new Error(`${OURS}/manifest.json is missing. Our own pictures are drawn by npm run pictures, and committed.`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Loads images.ts the way the app does, except that a picture is its path and not a number, so a test can see which one it is.
 * `bundled` is every picture that ends up inside the app because of it, shown or not.
 */
export function pictures(app = APP): Pictures & { bundled: string[] } {
  const bundled = new Set<string>();
  const loaded = new Map<string, { exports: unknown }>();
  const load = (file: string): unknown => {
    const known = loaded.get(file);
    if (known) return known.exports;
    const module = { exports: {} as unknown };
    loaded.set(file, module);
    const text = readFileSync(file, 'utf8');
    if (file.endsWith('.json')) return (module.exports = JSON.parse(text));
    const js = ts.transpileModule(text, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const from = (name: string): unknown => {
      if (!/^(\.|@\/)/.test(name)) return installed(name);
      const path = name.startsWith('@/') ? join(app, 'src', name.slice(2)) : resolve(dirname(file), name);
      if (/\.(webp|png)$/.test(path)) {
        const picture = relative(app, path).split(sep).join('/');
        bundled.add(picture);
        return picture;
      }
      const found = ['', '.ts', '.tsx', '/index.ts'].map((end) => path + end).find((p) => /\.\w+$/.test(p) && existsSync(p));
      if (!found) throw new Error(`${relative(app, file)} needs ${name}, which is not there`);
      return load(found);
    };
    compileFunction(js, ['require', 'module', 'exports'], { filename: file })(from, module, module.exports);
    return module.exports;
  };
  const images = load(join(app, 'src/data/exercises/images.ts')) as Pictures;
  return { exerciseImages: images.exerciseImages, exerciseThumb: images.exerciseThumb, bundled: [...bundled] };
}

/** "kit-cable-start" for one of our own drawings. The whole path for anything else, so a wrong one can be read in the result. */
export const named = (picture: string | undefined): string =>
  picture?.startsWith(`${OURS}/`) ? picture.slice(OURS.length + 1).replace(/\.webp$/, '') : String(picture);
/** What a picture is of: the id of a lift, or "kit-cable". */
export const subject = (picture: string | undefined): string => named(picture).replace(/-(start|end|thumb)$/, '');

export const KITS = ['kit-barbell', 'kit-dumbbell', 'kit-cable', 'kit-machine', 'kit-bodyweight'];

/** The equipment row of the table "Data it reads and writes" in docs/specs/pictures.md, with the library's words for it. */
export const KIT_OF: readonly (readonly [equipment: string, kit: string])[] = [
  ['barbell', 'kit-barbell'],
  ['ez_bar', 'kit-barbell'],
  ['trap_bar', 'kit-barbell'],
  ['plates', 'kit-barbell'],
  ['dumbbell', 'kit-dumbbell'],
  ['kettlebell', 'kit-dumbbell'],
  ['cable', 'kit-cable'],
  ['resistance_band', 'kit-cable'],
  ['loop_band', 'kit-cable'],
  ['machine', 'kit-machine'],
  ['smith_machine', 'kit-machine'],
  ['lat_pulldown_machine', 'kit-machine'],
  ['leg_press', 'kit-machine'],
  ['hack_squat', 'kit-machine'],
  ['leg_extension', 'kit-machine'],
  ['leg_curl', 'kit-machine'],
  ['pec_deck', 'kit-machine'],
  ['bodyweight', 'kit-bodyweight'],
  ['rings', 'kit-bodyweight'],
  ['pull_up_bar', 'kit-bodyweight'],
];
/** The pictures that would be right. The table has no line for a few rare kinds, like a sled: there any of the five will do. */
export const kitsFor = (equipment: string): string[] => {
  const kit = KIT_OF.find(([word]) => word === equipment)?.[1] ?? (equipment.endsWith('_machine') ? 'kit-machine' : null);
  return kit ? [kit] : KITS;
};

/**
 * A copy of the app in a temporary folder, with its own picture list to change. `build` is what `npm ci` runs, on every machine
 * that builds the app. The set of lifts is copied too, so nothing has to be fetched.
 */
export function copyOfTheApp() {
  drawn();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'telic-pictures-')));
  for (const part of ['package.json', 'scripts', 'src', OURS]) cpSync(join(APP, part), join(dir, part), { recursive: true });
  symlinkSync(join(APP, 'node_modules'), join(dir, 'node_modules'), 'junction');
  const file = (name: string) => join(dir, OURS, name);
  return {
    dir,
    /** Adds a drawing to the list, with its files. The picture itself does not matter here. */
    draw(id: string, poses: string[], approved: boolean) {
      const lift = library().find((l) => l.id === id);
      const entry: Drawn = {
        poses,
        thumb: 'start',
        approved,
        main: lift?.primaryMuscles ?? [],
        also: lift?.secondaryMuscles ?? [],
      };
      writeFileSync(file('manifest.json'), JSON.stringify({ ...drawn(dir), [id]: entry }, null, 2));
      for (const pose of [...poses, 'thumb'])
        copyFileSync(file(`kit-barbell-${pose === 'thumb' ? 'thumb' : 'start'}.webp`), file(`${id}-${pose}.webp`));
    },
    lose(name: string) {
      rmSync(file(name));
    },
    build() {
      const { postinstall } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts;
      const run = spawnSync(postinstall, {
        cwd: dir,
        shell: true,
        encoding: 'utf8',
        // Nothing may be fetched in a test: every request goes to a port where nobody answers.
        env: { ...process.env, NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9' },
      });
      return { passed: run.status === 0, said: `${run.stdout}${run.stderr}` };
    },
    remove() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
