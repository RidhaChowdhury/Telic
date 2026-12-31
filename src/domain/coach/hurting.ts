import { BODY_PARTS, type BodyPart } from '@/contracts/safety';

import type { Exercise } from '../lifting/types';

/**
 * What loads each body part. The lists are the ones of Coach-Hurts on the canvas, for the lifts and sports of that screen.
 * Every other lift goes by muscle and movement, and every other sport by the table below. A physio or a qualified coach
 * signs all of it off (SAFE-006), and what they reject changes here. In doubt a lift goes out and a session is eased.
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

interface Rule {
  /** A lift with one of these as a main muscle is out. */
  readonly main: readonly string[];
  /** And one that only helps with one of these. */
  readonly helps?: readonly string[];
  /** Movements that load the part, whatever muscle they are filed under. Read in the lift's id and name. */
  readonly moves: RegExp;
  /** An own lift goes out when it works any of these: its name says nothing that can be trusted. */
  readonly own: readonly string[];
}

const ARMS = [
  'biceps_brachii',
  'triceps_brachii',
  'brachialis',
  'brachioradialis',
  'forearm_flexors',
  'forearm_extensors',
  'forearms',
];
const DELTS = ['anterior_deltoid', 'lateral_deltoid', 'posterior_deltoid'];
const GRIP = ['forearm_flexors', 'forearm_extensors', 'forearms'];
const CALVES = ['gastrocnemius', 'soleus', 'tibialis_anterior'];
const TRUNK = ['erector_spinae', 'quadratus_lumborum', 'rectus_abdominis', 'obliques', 'transverse_abdominis'];

const RULES: Readonly<Record<BodyPart, Rule>> = {
  shoulder: {
    main: [...DELTS, 'pectoralis_major', 'infraspinatus_teres_minor', 'supraspinatus'],
    helps: ['anterior_deltoid', 'lateral_deltoid'],
    moves:
      /(?<!leg )press|push ?ups?|\bdips?\b|\bfly\b|flye|(front|lateral) raise|overhead|snatch|jerk|thruster|handstand|muscle ?ups?|pull ?over|upright row|behind the neck|get ?ups?|windmill|halo|slam|wall ball|plank|crawl|triceps? (extension|dip)|skull|straight arm|renegade|lever|flag|shoulderstand|headstand|tabletop|reverse plank|thoracic bridge|inchworm|\bdog\b|crow|clean|swing|carry|farmer|l sit|rollout|ab wheel|sled|high pull|arnold/,
    own: [...DELTS, 'pectoralis_major', 'latissimus_dorsi', 'trapezius', 'rhomboids', 'serratus_anterior', 'triceps_brachii'],
  },
  elbow: {
    main: ARMS,
    moves: /\bdips?\b|pull ?ups?|chin ?ups?|muscle ?ups?|close grip|diamond|skull|rope climb|\bhang\b|plank|renegade|lever|flag/,
    own: [...ARMS, 'latissimus_dorsi', 'pectoralis_major'],
  },
  wrist: {
    main: [...GRIP, 'biceps_brachii'],
    moves:
      /(?<!leg )press|push ?ups?|\bdips?\b|handstand|planche|plank|crawl|crow|\bdog\b|mountain climber|clean|snatch|jerk|thruster|front squat|zercher|wrist|rollout|get ?ups?|carry|farmer|hang\b|renegade|shoulderstand|headstand|tabletop|inchworm|skull|upright row|lever|flag|l sit/,
    own: [...ARMS, ...DELTS, 'pectoralis_major'],
  },
  back: {
    main: TRUNK,
    helps: ['erector_spinae', 'quadratus_lumborum'],
    moves:
      /(?<!split )squat|deadlift|good morning|\brows?\b|swing|clean|snatch|jerk|thruster|overhead|push press|shoulder press|military|\bohp\b|carry|farmer|sit ?ups?|crunch|leg raise|knee raise|toes to bar|russian|rollout|ab wheel|superman|bridge|hip thrust|glute drive|pull through|get ?ups?|windmill|slam|v ups?\b|arnold|landmine|sled|wall ball|high pull|behind the neck press|lunge press/,
    own: [...TRUNK, 'gluteus_maximus', 'hamstrings', 'latissimus_dorsi', 'rhomboids', 'trapezius'],
  },
  hip: {
    main: ['gluteus_maximus', 'gluteus_medius', 'adductors', 'abductors', 'hip_flexors'],
    moves:
      /squat|lunge|deadlift|\brdl\b|good morning|step ?up|jump|swing|thrust|bridge|clean|snatch|thruster|leg press|sled|get ?ups?|burpee|jerk|carry|farmer|chair pose|side angle|warrior/,
    own: ['gluteus_maximus', 'gluteus_medius', 'adductors', 'abductors', 'hip_flexors', 'hamstrings', 'quadriceps'],
  },
  knee: {
    main: ['quadriceps'],
    helps: ['quadriceps'],
    moves:
      /squat|lunge|step ?up|jump|leg press|pistol|thruster|clean|snatch|jerk|push press|sled|burpee|wall ball|swing|wall sit|chair pose|warrior|copenhagen|get ?ups?/,
    own: ['quadriceps', 'hamstrings', 'gluteus_maximus', 'gastrocnemius'],
  },
  ankle: {
    main: CALVES,
    moves:
      /calf|squat|lunge|step ?up|jump|\bbox\b|pistol|burpee|sled|carry|walk|skip|thruster|clean|snatch|jerk|wall sit|wall ball|warrior|stance|swing|(tree|dancer|eagle|half moon|chair) pose|heel to toe|single leg.*(deadlift|rdl)/,
    own: [...CALVES, 'quadriceps', 'gluteus_maximus'],
  },
  neck: {
    main: ['trapezius', 'anterior_deltoid'],
    moves:
      /overhead|shoulder press|military|\bohp\b|push press|jerk|snatch|thruster|handstand|pike|headstand|shoulderstand|neck|shrug|upright row|good morning|(?<!romanian )deadlift|(barbell|front|box|pause|zercher|smith machine)\b.*squat|sit ?ups?|crunch|carry|farmer/,
    own: ['trapezius', ...DELTS, 'erector_spinae'],
  },
};

/** Whether this lift loads the part. One the app does not know, or with no muscles to go by, counts as loading it. */
export function loads(part: BodyPart, id: string, lift: Exercise | undefined): boolean {
  if (HURT_LIFTS[part].includes(id)) return true;
  if (DRAWN.has(id)) return false;
  if (!lift || lift.primaryMuscles.length === 0) return true;
  const rule = RULES[part];
  const worked = [...lift.primaryMuscles, ...lift.secondaryMuscles];
  return (
    lift.primaryMuscles.some((m) => rule.main.includes(m)) ||
    lift.secondaryMuscles.some((m) => rule.helps?.includes(m)) ||
    (lift.custom === true && worked.some((m) => rule.own.includes(m))) ||
    rule.moves.test(`${id} ${lift.name}`.toLowerCase().replace(/[-_]/g, ' '))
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
