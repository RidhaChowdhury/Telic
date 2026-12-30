import { existsSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

import { APP, copyOfTheApp, KITS, library, pictures } from './pictures';

/** The list of pictures is assets/exercises/manifest.json. The build that holds it against the lifts is what `npm ci` runs. */
describe('when the app is built', () => {
  let app: ReturnType<typeof copyOfTheApp>;
  beforeEach(() => {
    app = copyOfTheApp();
    app.draw('bench-press', ['start', 'end'], true);
  });
  afterEach(() => app?.remove());

  it('[LIFT-021] a list that fits the lifts and its files passes', () => {
    expect(app.build()).toMatchObject({ passed: true });
  }, 60_000);

  it('[LIFT-021] a picture with no lift stops it, and is named', () => {
    app.draw('moon-press', ['start', 'end'], true);
    const { passed, said } = app.build();
    expect(passed).toBe(false);
    expect(said).toContain('moon-press');
  }, 60_000);

  it.each([
    ['the start of a lift', 'bench-press-start.webp'],
    ['the finish of a lift', 'bench-press-end.webp'],
    ['the small picture of a lift', 'bench-press-thumb.webp'],
    ['a picture of equipment', 'kit-cable-start.webp'],
    ['the small picture of equipment', 'kit-cable-thumb.webp'],
  ])(
    '[LIFT-021] %s that is missing stops it, and is named',
    (_, file) => {
      app.lose(file);
      const { passed, said } = app.build();
      expect(passed).toBe(false);
      expect(said).toContain(file);
    },
    60_000,
  );
});

describe('in airplane mode', () => {
  it('[LIFT-021] every picture that can show is a file inside the app, and opens', async () => {
    const { exerciseImages, exerciseThumb } = pictures();
    const own = KITS.map((kit) => ['own-1', kit.replace('kit-', '')] as const);
    const all = [...library().map((l) => [l.id, l.equipment] as const), ...own];
    const shown = new Set(all.flatMap(([id, equipment]) => [...exerciseImages(id, equipment), exerciseThumb(id, equipment)]));
    expect(shown.size).toBeGreaterThanOrEqual(KITS.length * 2);
    const broken: string[] = [];
    for (const picture of shown) {
      const opens =
        existsSync(join(APP, picture)) &&
        (await sharp(join(APP, picture))
          .stats()
          .catch(() => null));
      if (!opens) broken.push(picture);
    }
    expect(broken).toEqual([]);
  }, 60_000);

  it("[LIFT-021] the app carries our own drawings and nobody else's", () => {
    const { bundled } = pictures();
    expect(bundled.length).toBeGreaterThan(0);
    expect(bundled.filter((picture) => !picture.startsWith('assets/exercises/')).slice(0, 5)).toEqual([]);
  });
});
