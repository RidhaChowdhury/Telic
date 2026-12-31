import { BODY_PARTS, type BodyPart } from '@/contracts/safety';

import type { Exercise } from '../lifting/types';
import { SPARING } from './spares';

/**
 * What loads each body part. The lists are the ones of Coach-Hurts on the canvas, for the lifts and sports of that screen.
 * Every other lift stays only when `spares.ts` shows it to spare the part, and every other sport goes by the table below. A
 * physio or a qualified coach signs all of it off (SAFE-006), and what they reject changes here. In doubt a lift goes out
 * and a session is eased.
 */
export const HURT_LIFTS: Readonly<Record<BodyPart, readonly string[]>> = {
  shoulder: [
    'bench-press',
    'lateral-raise',
    'incline-db-press',
    'seated-barbell-overhead-press',
    'cable-fly',
    'cable-lateral-raise',
    'cable-overhead-tricep-extension',
    'dips',
    'face-pull',
  ],
  elbow: ['weighted-pull-up', 'tricep-pushdown', 'cable-overhead-tricep-extension', 'dips', 'hammer-curl', 'cable-curl'],
  wrist: ['bench-press', 'incline-db-press', 'seated-barbell-overhead-press', 'dips', 'cable-curl'],
  back: [
    'seated-cable-row',
    'squat',
    'romanian-deadlift',
    'seated-barbell-overhead-press',
    'deadlift',
    't-bar-row',
    'hip-thrust',
  ],
  hip: ['squat', 'romanian-deadlift', 'leg-press', 'deadlift', 'hip-thrust', 'bulgarian-split-squat'],
  knee: ['squat', 'leg-press', 'bulgarian-split-squat', 'leg-extension'],
  ankle: ['squat', 'standing-calf-raise', 'bulgarian-split-squat'],
  neck: ['seated-barbell-overhead-press', 'squat', 'deadlift'],
};

/** Every lift of that screen. For these the lists say all there is to say: one that is not on a part's list stays. */
const DRAWN: ReadonlySet<string> = new Set([...Object.values(HURT_LIFTS).flat(), 'seated-cable-row', 'leg-curl', 'lat-pulldown']);

const spared = (part: BodyPart, id: string) => SPARING.some((k) => k.spares.includes(part) && k.ids.includes(id));

const DELTS = ['anterior_deltoid', 'lateral_deltoid', 'posterior_deltoid'];
const GRIP = ['forearm_flexors', 'forearm_extensors', 'forearms'];
const ARMS = ['biceps_brachii', 'triceps_brachii', 'brachialis', 'brachioradialis', ...GRIP];
const CALVES = ['gastrocnemius', 'soleus', 'tibialis_anterior'];
const TRUNK = ['erector_spinae', 'quadratus_lumborum', 'rectus_abdominis', 'obliques', 'transverse_abdominis'];

/**
 * The muscles of each part. A lift that has one of them as a main muscle, or for some parts as a helping one, is out,
 * whatever its row says. So a change in the library's muscles can only take more out.
 */
const OF_THE_PART: Readonly<Record<BodyPart, { readonly main: readonly string[]; readonly helps?: readonly string[] }>> = {
  shoulder: {
    main: [...DELTS, 'pectoralis_major', 'infraspinatus_teres_minor', 'supraspinatus'],
    helps: ['anterior_deltoid', 'lateral_deltoid'],
  },
  elbow: { main: ARMS },
  wrist: { main: [...GRIP, 'biceps_brachii'] },
  back: { main: TRUNK, helps: ['erector_spinae', 'quadratus_lumborum'] },
  hip: { main: ['gluteus_maximus', 'gluteus_medius', 'adductors', 'abductors', 'hip_flexors'], helps: ['hip_flexors'] },
  knee: { main: ['quadriceps'], helps: ['quadriceps'] },
  ankle: { main: CALVES },
  neck: { main: ['trapezius', 'anterior_deltoid'] },
};

/**
 * The person's own lifts. Their names say nothing that can be trusted, so one stays only when it is filed as one muscle
 * alone, on a machine, a cable or dumbbells, and that muscle is far from the part. Lower body under load is kept only on a
 * machine where the part could carry the weight.
 */
type Own = readonly [muscles: readonly string[], equipment: readonly string[]];
const HELD = ['dumbbell', 'cable', 'machine'];
const FIXED = ['cable', 'machine'];
const LEGS = ['quadriceps', 'hamstrings', 'gluteus_maximus', 'gastrocnemius'];
const CURLS = ['biceps_brachii', 'forearm_flexors'];
const UPPER = [...CURLS, 'triceps_brachii', 'pectoralis_major', 'lateral_deltoid'];
const OWN: Readonly<Record<BodyPart, readonly Own[]>> = {
  shoulder: [[[...CURLS, ...LEGS], HELD]],
  elbow: [[LEGS, FIXED]],
  wrist: [[LEGS, FIXED]],
  back: [
    [CURLS, HELD],
    [['hamstrings', 'gastrocnemius'], ['machine']],
  ],
  hip: [
    [UPPER, HELD],
    [['hamstrings'], ['machine']],
  ],
  knee: [
    [[...UPPER, 'latissimus_dorsi', 'rectus_abdominis'], HELD],
    [['hamstrings'], ['machine']],
  ],
  ankle: [
    [[...UPPER, 'latissimus_dorsi', 'rectus_abdominis'], HELD],
    [['quadriceps', 'hamstrings'], ['machine']],
  ],
  neck: [
    [[...CURLS, 'triceps_brachii', 'pectoralis_major'], HELD],
    [['hamstrings', 'gastrocnemius'], ['machine']],
  ],
};

const ownSpares = (part: BodyPart, lift: Exercise) =>
  lift.liftType === 'isolation' &&
  lift.secondaryMuscles.length === 0 &&
  OWN[part].some(
    ([muscles, equipment]) => equipment.includes(lift.equipment) && lift.primaryMuscles.every((m) => muscles.includes(m)),
  );

/** Whether this lift loads the part. It does unless something shows that it spares it. */
export function loads(part: BodyPart, id: string, lift: Exercise | undefined): boolean {
  if (HURT_LIFTS[part].includes(id)) return true;
  if (DRAWN.has(id)) return false;
  if (!lift || lift.primaryMuscles.length === 0) return true;
  if (lift.custom === true) return !ownSpares(part, lift);
  const { main, helps } = OF_THE_PART[part];
  return (
    !spared(part, id) ||
    lift.primaryMuscles.some((m) => main.includes(m)) ||
    lift.secondaryMuscles.some((m) => helps?.includes(m))
  );
}

/** The sports of the drawing: those that load the part hard are taken out, those that load it a little are made easy. */
export const HURT_SPORTS: Readonly<Record<BodyPart, { readonly hard: readonly string[]; readonly little: readonly string[] }>> = {
  shoulder: { hard: ['swim', 'boxing'], little: ['climb', 'tennis'] },
  elbow: { hard: ['climb'], little: ['row', 'tennis'] },
  wrist: { hard: ['boxing'], little: ['climb', 'tennis'] },
  back: { hard: ['run', 'row'], little: ['bike'] },
  hip: { hard: ['run', 'bjj'], little: ['bike', 'soccer'] },
  knee: { hard: ['run', 'soccer', 'basketball', 'ski'], little: ['tennis', 'bike'] },
  ankle: { hard: ['run', 'soccer', 'basketball', 'tennis'], little: ['climb'] },
  neck: { hard: ['bjj'], little: ['bike', 'swim'] },
};
const DRAWN_SPORTS: ReadonlySet<string> = new Set(Object.values(HURT_SPORTS).flatMap((part) => [...part.hard, ...part.little]));

/**
 * The other sports of the app (docs/specs/sports.md, sections 4 and 5): the parts each loads hard, and those it leaves
 * alone. Any part named in neither is eased, and so is every part for a sport that is not here.
 */
type Parts = readonly BodyPart[];
const sport = (hard: Parts, free: Parts = []) => ({ hard, free });
const COURT = sport(['ankle']);
const MIXED = sport(['knee', 'ankle']);
const PADDLE = sport(['shoulder', 'back'], ['knee', 'ankle']);
const EVERY: Parts = BODY_PARTS;
const OTHER_SPORTS: Readonly<Record<string, ReturnType<typeof sport>>> = {
  walk: sport([], ['shoulder', 'elbow', 'wrist', 'neck']),
  hike: sport(['hip', 'knee', 'ankle'], ['elbow', 'wrist']),
  pickleball: COURT,
  padel: COURT,
  badminton: COURT,
  squash: COURT,
  racquetball: COURT,
  volleyball: sport(['shoulder', 'wrist', 'knee', 'ankle']),
  rugby: sport(EVERY),
  football: sport(EVERY),
  hockey: sport(['back', 'hip', 'knee', 'ankle']),
  ultimate: sport(['hip', 'knee', 'ankle']),
  'muay-thai': sport(['shoulder', 'wrist', 'hip', 'knee', 'ankle', 'neck']),
  karate: sport(['shoulder', 'wrist', 'hip', 'knee', 'ankle']),
  mma: sport(EVERY),
  wrestling: sport(EVERY),
  judo: sport(EVERY),
  crossfit: sport(['shoulder', 'back', 'knee']),
  hyrox: sport(['shoulder', 'back', 'hip', 'knee', 'ankle']),
  hiit: MIXED,
  bootcamp: MIXED,
  circuits: MIXED,
  dance: sport(['knee', 'ankle']),
  snowboard: sport(['wrist', 'knee', 'ankle']),
  skate: sport(['knee', 'ankle']),
  kayak: PADDLE,
  canoe: PADDLE,
  sup: PADDLE,
  wheelchair: sport(['shoulder', 'elbow', 'wrist'], ['hip', 'knee', 'ankle']),
  triathlon: sport(['shoulder', 'back', 'hip', 'knee', 'ankle']),
};

/** How hard a session of this sport is on the part: taken out, made easy, or left as it is. */
export function sportLoad(part: BodyPart, sportId: string): 'hard' | 'little' | null {
  if (DRAWN_SPORTS.has(sportId)) {
    return HURT_SPORTS[part].hard.includes(sportId) ? 'hard' : HURT_SPORTS[part].little.includes(sportId) ? 'little' : null;
  }
  const row = OTHER_SPORTS[sportId];
  return row?.hard.includes(part) ? 'hard' : row?.free.includes(part) ? null : 'little';
}

export const HURT_NOTE = 'Pain that lasts or gets worse: see a doctor or physio.';

export const isBodyPart = (x: string): x is BodyPart => (BODY_PARTS as readonly string[]).includes(x);
