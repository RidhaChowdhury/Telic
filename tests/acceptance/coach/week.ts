import type { BodyOf } from '@/contracts/records';
import type { BodyPart } from '@/contracts/safety';
import { fittedPlan, imBack, shortOnTime, somethingHurts, travelling } from '@/domain/coach/situations';
import { addDays } from '@/domain/dates';
import {
  DEFAULT_LIFTING,
  planFor,
  type Exercise,
  type ExercisePlan,
  type LiftingSettings,
  type LiftType,
  type Routine,
} from '@/domain/lifting';

/**
 * An invented week, and what the coach rules are told about it. All of them are in `@/domain/coach/situations`:
 *
 *   somethingHurts({ id, part, day })               -> { situation, note }: `note` is the line about seeing a doctor
 *   travelling({ id, from, until, equipment })      -> the situation. `until` is the last day away
 *   shortOnTime({ id, day, minutes })               -> the situation
 *   imBack(situations, day)                         -> all situations, as they are once the person is back
 *   fittedPlan(plan)                                -> the sessions there will be, with every situation counted in
 *
 * A situation is the record of the contract. The plan in `Plan` is always the normal one, as the person made it, so the
 * normal plan is back as soon as a situation is over or put back.
 *
 * What fittedPlan gives back is a list of planned sessions, each with all its fields and `lifts`: its exercises in order, with
 * the sets of that day. `lifts` is empty for other sports. A session that is taken out is not in the list, and a day with no
 * session in it is a rest day.
 */
export type Planned = BodyOf<'planned'>;
export type Situation = BodyOf<'situation'>;
export type Fitted = Planned & { readonly lifts: readonly ExercisePlan[] };
export { imBack, shortOnTime, somethingHurts, travelling };

export interface Plan {
  readonly planned: readonly Planned[];
  readonly routines: readonly Routine[];
  readonly situations: readonly Situation[];
  /** Every lift the app knows. A trip finds its replacements here. */
  readonly library: readonly Exercise[];
  readonly settings: LiftingSettings;
}

/** A Tuesday. */
export const TODAY = '2026-12-22';
export const TOMORROW = '2026-12-23';
/** The seventh day, today counted. */
export const DAY_7 = '2026-12-28';
export const DAY_8 = '2026-12-29';
/** Every day from the first, so many of them. */
export const days = (first: string, count: number) => Array.from({ length: count }, (_, i) => addDays(first, i));

type Row = readonly [id: string, equipment: string, liftType: LiftType, muscle: string];
const LEGS = ['quadriceps', 'hamstrings', 'gluteus_maximus', 'gastrocnemius'];
const exercise = ([id, equipment, liftType, muscle]: Row): Exercise => ({
  id,
  name: id.replace(/-/g, ' '),
  liftType,
  equipment,
  lowerBody: LEGS.includes(muscle),
  primaryMuscles: [muscle],
  secondaryMuscles: [],
});

/** The 25 lifts of the week on the canvas. */
const IN_THE_PLAN: readonly Exercise[] = (
  [
    ['bench-press', 'barbell', 'compound', 'pectoralis_major'],
    ['weighted-pull-up', 'pull_up_bar', 'compound', 'latissimus_dorsi'],
    ['seated-cable-row', 'cable', 'two-muscle', 'latissimus_dorsi'],
    ['lateral-raise', 'dumbbell', 'isolation', 'lateral_deltoid'],
    ['tricep-pushdown', 'cable', 'isolation', 'triceps_brachii'],
    ['squat', 'barbell', 'compound', 'quadriceps'],
    ['romanian-deadlift', 'barbell', 'compound', 'hamstrings'],
    ['leg-press', 'leg_press', 'two-muscle', 'quadriceps'],
    ['leg-curl', 'leg_curl', 'isolation', 'hamstrings'],
    ['standing-calf-raise', 'standing_calf_raise_machine', 'isolation', 'gastrocnemius'],
    ['incline-db-press', 'dumbbell', 'two-muscle', 'pectoralis_major'],
    ['seated-barbell-overhead-press', 'barbell', 'compound', 'anterior_deltoid'],
    ['cable-fly', 'cable', 'isolation', 'pectoralis_major'],
    ['cable-lateral-raise', 'cable', 'isolation', 'lateral_deltoid'],
    ['cable-overhead-tricep-extension', 'cable', 'isolation', 'triceps_brachii'],
    ['dips', 'dip_station', 'two-muscle', 'pectoralis_major'],
    ['deadlift', 'barbell', 'compound', 'erector_spinae'],
    ['lat-pulldown', 'cable', 'two-muscle', 'latissimus_dorsi'],
    ['t-bar-row', 'barbell', 'compound', 'rhomboids'],
    ['face-pull', 'cable', 'two-muscle', 'posterior_deltoid'],
    ['hammer-curl', 'dumbbell', 'isolation', 'brachialis'],
    ['cable-curl', 'cable', 'isolation', 'biceps_brachii'],
    ['hip-thrust', 'barbell', 'compound', 'gluteus_maximus'],
    ['bulgarian-split-squat', 'dumbbell', 'two-muscle', 'quadriceps'],
    ['leg-extension', 'leg_extension', 'isolation', 'quadriceps'],
  ] as const
).map(exercise);
/** What else there is to choose from: something with dumbbells and something with nothing, for the main muscles of Upper. */
const OTHERS: readonly Exercise[] = (
  [
    ['db-bench-press', 'dumbbell', 'two-muscle', 'pectoralis_major'],
    ['bent-over-db-row', 'dumbbell', 'two-muscle', 'latissimus_dorsi'],
    ['overhead-tricep-extension', 'dumbbell', 'isolation', 'triceps_brachii'],
    ['push-up', 'bodyweight', 'two-muscle', 'pectoralis_major'],
    ['superman-row', 'bodyweight', 'two-muscle', 'latissimus_dorsi'],
    ['bodyweight-lateral-raise', 'bodyweight', 'isolation', 'lateral_deltoid'],
    ['diamond-push-ups', 'bodyweight', 'two-muscle', 'triceps_brachii'],
    ['machine-press', 'chest_press_machine', 'two-muscle', 'pectoralis_major'],
    ['barbell-row', 'barbell', 'compound', 'latissimus_dorsi'],
  ] as const
).map(exercise);
export const LIBRARY = [...IN_THE_PLAN, ...OTHERS];
export const known = (id: string): Exercise => LIBRARY.find((e) => e.id === id)!;

/**
 * Which of those lifts load each part: the list of Coach-Hurts on the canvas. It is a starting list. A physio or a qualified
 * coach signs it off (SAFE-006), and what they reject changes here and in the app together.
 */
export const LISTED: Readonly<Record<BodyPart, readonly string[]>> = {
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

/** The other sports, from the same screen. Those that load the part hard are out, those that load it a little are eased. */
export const SPORTS = ['run', 'bike', 'swim', 'row', 'climb', 'tennis', 'soccer', 'basketball', 'boxing', 'bjj', 'ski'] as const;
type Sport = (typeof SPORTS)[number];
export const LOADED: Readonly<Record<BodyPart, { readonly hard: readonly Sport[]; readonly little: readonly Sport[] }>> = {
  shoulder: { hard: ['swim', 'boxing'], little: ['climb', 'tennis'] },
  elbow: { hard: ['climb'], little: ['row', 'tennis'] },
  wrist: { hard: ['boxing'], little: ['climb', 'tennis'] },
  back: { hard: ['run', 'row'], little: ['bike'] },
  hip: { hard: ['run', 'bjj'], little: ['bike', 'soccer'] },
  knee: { hard: ['run', 'soccer', 'basketball', 'ski'], little: ['tennis', 'bike'] },
  ankle: { hard: ['run', 'soccer', 'basketball', 'tennis'], little: ['climb'] },
  neck: { hard: ['bjj'], little: ['bike', 'swim'] },
};

/** A saved workout. The key of a lift in it is its id. */
export const routine = (id: string, lifts: readonly (readonly [id: string, sets: number])[]): Routine => ({
  id,
  name: id,
  order: 0,
  exercises: lifts.map(([lift, sets]) => planFor(known(lift), lift, sets)),
});
export const UPPER = routine('upper', [
  ['bench-press', 4],
  ['weighted-pull-up', 4],
  ['seated-cable-row', 3],
  ['lateral-raise', 3],
  ['tricep-pushdown', 3],
]);
export const LOWER = routine('lower', [
  ['squat', 4],
  ['romanian-deadlift', 3],
  ['leg-press', 3],
  ['leg-curl', 3],
  ['standing-calf-raise', 3],
]);
export const PUSH = routine('push', [
  ['incline-db-press', 4],
  ['seated-barbell-overhead-press', 3],
  ['cable-fly', 3],
  ['cable-lateral-raise', 4],
  ['cable-overhead-tricep-extension', 2],
  ['dips', 2],
]);
/** Every lift of the plan in one workout. */
export const ALL = routine(
  'all',
  IN_THE_PLAN.map((e) => [e.id, 3] as const),
);

/** A day of lifting. Its id is the workout and the day, so the same workout can be planned twice. */
export const lifting = (day: string, workout: Routine, over: Partial<Planned> = {}): Planned => ({
  id: `${workout.id}-${day}`,
  day,
  order: 0,
  sportId: 'lift',
  routineId: workout.id,
  title: workout.name,
  style: null,
  minutes: 52,
  effort: 'moderate',
  fixed: false,
  status: 'planned',
  offer: null,
  ...over,
});
/** Any other session: 90 hard minutes. */
export const sport = (day: string, sportId: string, over: Partial<Planned> = {}): Planned => ({
  ...lifting(day, UPPER),
  id: `${sportId}-${day}`,
  sportId,
  routineId: null,
  title: sportId,
  minutes: 90,
  effort: 'hard',
  ...over,
});

/** The sessions there will be. The situations are stored and read again first, as after closing the app. */
export const fit = (
  planned: readonly Planned[],
  situations: readonly Situation[] = [],
  over: Partial<Plan> = {},
): readonly Fitted[] =>
  fittedPlan({
    planned,
    routines: [UPPER, LOWER, PUSH, ALL],
    library: LIBRARY,
    settings: DEFAULT_LIFTING,
    ...over,
    situations: JSON.parse(JSON.stringify(situations)) as Situation[],
  });
/** The same, for a plan with one session. Undefined: it is taken out. */
export const fitOne = (planned: Planned, situations: readonly Situation[] = [], over: Partial<Plan> = {}): Fitted | undefined =>
  fit([planned], situations, over)[0];

export const ids = (session: Fitted | undefined) => session?.lifts.map((l) => l.exerciseId);
export const sets = (session: Fitted | undefined) => session?.lifts.map((l) => l.sets);
export const daysOf = (sessions: readonly Fitted[]) => sessions.map((s) => s.day);

export const hurting = (part: BodyPart, day = TODAY): Situation => somethingHurts({ id: `hurts-${part}`, part, day }).situation;
/** Sick, until the person says otherwise. */
export const sickSince = (day: string): Situation => ({
  id: 'sick-1',
  kind: 'sick',
  from: day,
  until: null,
  detail: [],
  minutes: null,
});
export const trip = (from: string, until: string, equipment: 'hotel' | 'none' = 'hotel'): Situation =>
  travelling({ id: 'trip-1', from, until, equipment });
export const only = (minutes: number, day = TODAY): Situation => shortOnTime({ id: 'time-1', day, minutes });
