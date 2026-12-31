import { BODY_PARTS, type BodyPart } from '@/contracts/safety';
import { LIBRARY } from '@/data/exercises/library';

import { planFor, starterProgram, type Exercise } from '../../lifting';
import { HURT_LIFTS, loads } from '../hurting';
import { SPARING } from '../spares';

/**
 * The whole library against each sore part. The library is downloaded by `npm ci` and never committed, so only ids are
 * compared here: no name or instruction of it is written down or shown.
 */
const byId = new Map(LIBRARY.map((e) => [e.id, e]));
const stays = (part: BodyPart, id: string) => !loads(part, id, byId.get(id));
const staying = (part: BodyPart) => LIBRARY.filter((e) => stays(part, e.id));
const DRAWN = new Set([...Object.values(HURT_LIFTS).flat(), 'seated-cable-row', 'leg-curl', 'lat-pulldown']);
const idsWhere = (of: readonly Exercise[], test: (e: Exercise) => boolean) => of.filter(test).map((e) => e.id);
const named = (pattern: RegExp) => (e: Exercise) => pattern.test(e.id);
const on =
  (...equipment: string[]) =>
  (e: Exercise) =>
    equipment.includes(e.equipment);

describe('the rows of lifts that spare a part', () => {
  const rows = SPARING.flatMap((k) => k.ids);

  it('[COACH-004] name lifts of the library, each once, and parts that exist', () => {
    expect(rows.filter((id) => !byId.has(id))).toEqual([]);
    expect(rows.filter((id, i) => rows.indexOf(id) !== i)).toEqual([]);
    expect(SPARING.flatMap((k) => k.spares).filter((p) => !BODY_PARTS.includes(p))).toEqual([]);
  });

  it('[COACH-004] leave the lifts of the drawing to its lists', () => {
    expect(rows.filter((id) => DRAWN.has(id))).toEqual([]);
  });
});

const HANGING = on('pull_up_bar', 'rings', 'climbing_rope', 'suspension_trainer');
/** What no lift that stays may be, read from the library itself and not from the rows. */
const NEVER: Readonly<Record<BodyPart, readonly ((e: Exercise) => boolean)[]>> = {
  shoulder: [HANGING, named(/push-up|dips|handstand|planche|overhead|snatch|jerk|carry|get-up|pilates/)],
  elbow: [HANGING, named(/push-up|plank|dips|handstand|planche|zercher|clean|snatch|jerk|carry|pilates/)],
  wrist: [
    HANGING,
    named(/push-up|plank|dips|handstand|planche|clean|snatch|jerk|overhead-squat|carry|pilates|bridge-press|pike/),
  ],
  back: [named(/squat(?<!split-squat)|deadlift|good-morning|swing|clean|snatch|jerk|carry|sit-up|lunge|jump|planche/)],
  hip: [
    named(
      /squat|lunge|deadlift|good-morning|swing|clean|snatch|jerk|carry|jump|step-up|bridge|thrust|jefferson|extension-hold|back-extension|pike/,
    ),
  ],
  knee: [named(/squat|lunge|leg-extension|step-up|clean|snatch|jerk|carry|jump|high-pull|wall-sit|pistol|push-press/)],
  ankle: [named(/calf-raise|squat|lunge|step-up|clean|snatch|jerk|carry|jump|get-up|side-angle|push-press|pose|tandem-stance/)],
  neck: [
    named(/overhead-(press|carry|squat)|shoulder-press|snatch|jerk|shrug|pilates|flag|handstand|pike|sit-up|carry/),
    (e) => on('barbell', 'smith_machine')(e) && /squat|lunge|split|calf/.test(e.id),
  ],
};

describe.each(BODY_PARTS)('every lift of the library with a sore %s', (part) => {
  const left = staying(part).filter((e) => !DRAWN.has(e.id));

  it('[COACH-004] stays only by a row that spares the part', () => {
    const shown = new Set(SPARING.filter((k) => k.spares.includes(part)).flatMap((k) => k.ids));
    expect(idsWhere(left, (e) => !shown.has(e.id))).toEqual([]);
  });

  it('[COACH-004] is none that plainly loads it', () => {
    expect(NEVER[part].flatMap((test) => idsWhere(left, test))).toEqual([]);
  });

  it('[COACH-004] still leaves much to do, in the library and in the starter plan', () => {
    let n = 0;
    const { routines } = starterProgram(
      (id) => byId.get(id) ?? null,
      () => `r${n++}`,
    );
    expect(left.length).toBeGreaterThan(100);
    expect(routines.flatMap((r) => r.exercises).filter((l) => stays(part, l.exerciseId)).length).toBeGreaterThan(5);
  });
});

/** Lifts two reviews found staying in the plan at full. A `*` stands for every lift whose id begins so. */
const FOUND: Readonly<Record<BodyPart, string>> = {
  neck: 'barbell-lunge barbell-reverse-lunge sumo-squat heel-elevated-squat barbell-calf-raise smith-machine-reverse-lunge dragon-flag pilates-roll-over',
  elbow: 'zercher-squat barbell-zercher-hold barbell-zercher-squat-hold ring-l-sit hanging-* clean snatch clap-push-ups planche',
  wrist:
    'pilates-leg-pull-front pilates-leg-pull-back pilates-side-bend ball-pike stability-ball-knee-tuck thoracic-bridge overhead-squat ring-support-hold muscle-ups ring-muscle-up',
  shoulder: 'pilates-leg-pull-back bent-knee-copenhagen-raises captains-chair-* rope-climb',
  back: 'kettlebell-offset-reverse-lunge-and-press dumbbell-curl-and-press box-jump plyo-lunge kettlebell-rotational-lunge planche',
  hip: 'jefferson-curl back-extension machine-back-extension hanging-pike',
  ankle: 'kettlebell-turkish-get-ups extended-side-angle push-press',
  knee: 'kettlebell-overhead-carry kettlebell-sumo-high-pull',
};

describe.each(BODY_PARTS)('what the reviews found for a sore %s', (part) => {
  const ids = FOUND[part].split(' ').flatMap((id) => {
    if (!id.endsWith('*')) return [id];
    return LIBRARY.filter((e) => e.id.startsWith(id.slice(0, -1))).map((e) => e.id);
  });

  it('[COACH-004] is out', () => {
    expect(ids.filter((id) => !byId.has(id))).toEqual([]);
    expect(ids.filter((id) => stays(part, id))).toEqual([]);
  });
});

describe('what a third review found', () => {
  it.each<[BodyPart, string]>([
    ['hip', 'bicycle-crunch'],
    ['hip', 'cross-body-crunch'],
    ['elbow', 'kettlebell-reverse-lunge'],
    ['wrist', 'kettlebell-reverse-lunge'],
    ['shoulder', 'kettlebell-reverse-lunge'],
    ['ankle', 'push-up'],
    ['ankle', 'wide-grip-push-ups'],
    ['ankle', 'decline-push-up'],
    ['ankle', 'deficit-push-ups'],
    ['ankle', 'diamond-push-ups'],
    ['ankle', 'close-grip-push-ups'],
    ['ankle', 'incline-push-ups'],
  ])('[COACH-004] is out with a sore %s: %s', (part, id) => {
    expect(byId.has(id)).toBe(true);
    expect(stays(part, id)).toBe(false);
  });

  it('[COACH-004] keeps no lift with a sore hip that the hip flexors work in', () => {
    const flexes = (e: Exercise) => [...e.primaryMuscles, ...e.secondaryMuscles].includes('hip_flexors');
    expect(idsWhere(staying('hip'), (e) => !DRAWN.has(e.id) && flexes(e))).toEqual([]);
  });

  it('[COACH-004] keeps a push-up on the knees or against a wall with a sore ankle', () => {
    expect(['knee-push-ups', 'wall-push-ups'].filter((id) => !stays('ankle', id))).toEqual([]);
  });
});

describe('a lift that plainly does not touch the part', () => {
  it.each<[BodyPart, string]>([
    ['ankle', 'seated-dumbbell-curl'],
    ['wrist', 'leg-extension'],
    ['wrist', 'single-leg-extension'],
    ['shoulder', 'seated-leg-curl'],
    ['knee', 'machine-bicep-curl'],
    ['neck', 'hip-abduction'],
  ])('[COACH-004] stays with a sore %s: %s', (part, id) => {
    expect(stays(part, id)).toBe(true);
  });
});

describe('what a lift is filed under', () => {
  const lift = byId.get('seated-leg-curl')!;

  it('[COACH-004] takes a lift out when a muscle of the part helps, whatever its row says', () => {
    expect(loads('knee', lift.id, lift)).toBe(false);
    expect(loads('knee', lift.id, { ...lift, secondaryMuscles: ['quadriceps'] })).toBe(true);
  });

  it.each<[BodyPart, string]>([
    ['shoulder', 'pectoralis_major'],
    ['elbow', 'biceps_brachii'],
    ['wrist', 'forearm_flexors'],
    ['back', 'erector_spinae'],
    ['hip', 'gluteus_maximus'],
    ['knee', 'quadriceps'],
    ['ankle', 'soleus'],
    ['neck', 'trapezius'],
  ])('[COACH-004] takes a lift out when a muscle of a sore %s is its main one, whatever its row says', (part, muscle) => {
    expect(loads(part, lift.id, lift)).toBe(false);
    expect(loads(part, lift.id, { ...lift, primaryMuscles: [muscle], secondaryMuscles: [] })).toBe(true);
  });

  const own = (muscle: string, equipment = 'machine', liftType: Exercise['liftType'] = 'isolation'): Exercise => ({
    ...lift,
    id: 'mine',
    name: 'Mine',
    custom: true,
    liftType,
    equipment,
    primaryMuscles: [muscle],
    secondaryMuscles: [],
  });
  const out = (part: BodyPart, e: Exercise) => loads(part, planFor(e, 'a', 3).exerciseId, e);

  it('[COACH-004] keeps an own lift only when its muscle, kit and kind are far from the part', () => {
    expect(out('back', own('quadriceps'))).toBe(true);
    expect(out('neck', own('quadriceps'))).toBe(true);
    expect(out('neck', own('gluteus_maximus'))).toBe(true);
    expect(out('wrist', own('hamstrings'))).toBe(false);
    expect(out('ankle', own('biceps_brachii', 'dumbbell'))).toBe(false);
    expect(out('ankle', own('biceps_brachii', 'barbell'))).toBe(true);
    expect(out('ankle', own('biceps_brachii', 'dumbbell', 'compound'))).toBe(true);
    for (const part of BODY_PARTS) expect(out(part, own('quadriceps', 'bodyweight'))).toBe(true);
  });
});
