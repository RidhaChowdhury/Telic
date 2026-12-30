import { join } from 'node:path';

import sharp from 'sharp';

import { APP, copyOfTheApp, drawn, KIT_OF, KITS, kitsFor, library, named, pictures, subject } from './pictures';

const approved = (id: string) => drawn()[id]?.approved === true;

describe('a lift with no approved picture', () => {
  it('[LIFT-020] shows its equipment, for every lift in the library', () => {
    const { exerciseImages } = pictures();
    const waiting = library().filter((l) => !approved(l.id));
    const wrong = waiting.flatMap((l) => {
      const shown = exerciseImages(l.id).map(subject);
      return shown.length && shown.every((s) => kitsFor(l.equipment).includes(s))
        ? []
        : [`${l.id} (${l.equipment}): ${shown.join(', ') || 'nothing'}`];
    });
    expect(wrong).toEqual([]);
  });

  it('[LIFT-020] shows its equipment in a list too', () => {
    const { exerciseThumb } = pictures();
    const waiting = library().filter((l) => !approved(l.id));
    const wrong = waiting.flatMap((l) => {
      const shown = named(exerciseThumb(l.id));
      return kitsFor(l.equipment).some((kit) => shown === `${kit}-thumb`) ? [] : [`${l.id} (${l.equipment}): ${shown}`];
    });
    expect(wrong).toEqual([]);
  });
});

describe('a lift the person made', () => {
  it.each(KIT_OF)('[LIFT-020] with the equipment %s shows %s', (equipment, kit) => {
    const { exerciseImages, exerciseThumb } = pictures();
    expect(exerciseImages('own-1', equipment).map(subject)).toEqual([kit]);
    expect(named(exerciseThumb('own-1', equipment))).toBe(`${kit}-thumb`);
  });

  it('[LIFT-020] never shows a lift with a name that is alike', () => {
    const { exerciseImages, exerciseThumb } = pictures();
    for (const id of ['bench-press-1', 'my-bench-press', 'bench']) {
      expect(exerciseImages(id, 'dumbbell').map(subject)).toEqual(['kit-dumbbell']);
      expect(subject(exerciseThumb(id, 'dumbbell'))).toBe('kit-dumbbell');
    }
  });

  it.each([
    ['an old lift that only has a name', undefined, 'cable', ['kit-cable']],
    ['an old lift with nothing but a name', undefined, undefined, KITS],
    ['a lift whose equipment is not known', 'own-1', undefined, KITS],
    ['a lift with no equipment written down', 'own-1', '', KITS],
    ['equipment with a name nobody planned for', 'own-1', 'hovercraft', KITS],
  ])('[LIFT-020] %s still has a picture', (_, id, equipment, kits) => {
    const { exerciseImages, exerciseThumb } = pictures();
    const shown = exerciseImages(id, equipment);
    expect(shown).toHaveLength(1);
    expect(kits).toContain(subject(shown[0]));
    expect(kits).toContain(subject(exerciseThumb(id, equipment)));
  });
});

describe('the drawings that are there', () => {
  let app: ReturnType<typeof copyOfTheApp> | undefined;
  afterEach(() => {
    app?.remove();
    app = undefined;
  });

  /** Given bench press with a start and a finish, plank with one picture, both approved, and a squat nobody has approved. */
  const threeDrawings = () => {
    app = copyOfTheApp();
    app.draw('bench-press', ['start', 'end'], true);
    app.draw('plank', ['start'], true);
    app.draw('squat', ['start', 'end'], false);
    expect(app.build()).toMatchObject({ passed: true });
    return pictures(app.dir);
  };

  it('[LIFT-020] an approved lift shows its own picture, start before finish, and a hold shows one', () => {
    const { exerciseImages, exerciseThumb } = threeDrawings();
    expect(exerciseImages('bench-press').map(named)).toEqual(['bench-press-start', 'bench-press-end']);
    expect(named(exerciseThumb('bench-press'))).toBe('bench-press-thumb');
    expect(exerciseImages('plank').map(named)).toEqual(['plank-start']);
    expect(named(exerciseThumb('plank'))).toBe('plank-thumb');
  }, 60_000);

  it('[LIFT-020] a lift that is drawn but not approved shows its equipment', () => {
    const { exerciseImages, exerciseThumb } = threeDrawings();
    expect(exerciseImages('squat').map(subject)).toEqual(['kit-barbell']);
    expect(subject(exerciseThumb('squat'))).toBe('kit-barbell');
  }, 60_000);
});

describe('the pictures of equipment', () => {
  it('[LIFT-020] are never an empty tile, and no two are the same', async () => {
    const { exerciseImages, exerciseThumb } = pictures();
    const seen = new Set<string>();
    const kinds = ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'];
    for (const equipment of kinds) {
      for (const picture of [exerciseImages('own-1', equipment)[0]!, exerciseThumb('own-1', equipment)]) {
        const { data, info } = await sharp(join(APP, picture)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        let solid = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i]! > 200) solid += 1;
        // A hundredth of the tile is far less than any equipment covers.
        expect({ picture, seen: solid / (info.width * info.height) > 0.01 }).toEqual({ picture, seen: true });
        seen.add(data.toString('base64'));
      }
    }
    expect(seen.size).toBe(kinds.length * 2);
  });
});
