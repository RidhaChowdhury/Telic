import { BODY_PARTS, type BodyPart } from '@/contracts/safety';

/**
 * What loads each body part: the list of Coach-Hurts on the canvas. It is a starting list, and it names only the lifts and
 * sports of that screen. A physio or a qualified coach signs it off (SAFE-006), and what they reject changes here.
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

/** Other sports: those that load the part hard are taken out, those that load it a little are made easy. */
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

export const HURT_NOTE = 'Pain that lasts or gets worse: see a doctor or physio.';

export const isBodyPart = (x: string): x is BodyPart => (BODY_PARTS as readonly string[]).includes(x);
