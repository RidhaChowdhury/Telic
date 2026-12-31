import type { SetStyle } from '../log';
import type { DayKey } from '../types';

/** Decides the rep range, rest and warm-ups an exercise starts with. */
export type LiftType = 'compound' | 'two-muscle' | 'isolation';

/** An exercise the user can log: from the bundled library, or their own. */
export interface Exercise {
  readonly id: string;
  readonly name: string;
  readonly liftType: LiftType;
  /** RepDB's word for it: "barbell", "dumbbell", "cable", "bodyweight"... */
  readonly equipment: string;
  readonly lowerBody: boolean;
  readonly primaryMuscles: readonly string[];
  readonly secondaryMuscles: readonly string[];
  readonly custom?: boolean;
  /** Custom exercises can set their own range. */
  readonly repRange?: readonly [number, number];
}

/** How one exercise is done in a routine. Copied into the session when it starts, so later edits don't rewrite history. */
export interface ExercisePlan {
  /** Unique inside its routine or session. */
  readonly key: string;
  readonly exerciseId: string;
  readonly name: string;
  readonly liftType: LiftType;
  readonly equipment: string;
  readonly lowerBody: boolean;
  readonly sets: number;
  readonly repMin: number;
  readonly repMax: number;
  /** Weight added when every set tops the range. Null = 5 lb, or 10 lb for lower-body barbell lifts and pin stacks. */
  readonly stepKg: number | null;
  /** Null = the default for its lift type in lifting settings. */
  readonly restSec: number | null;
  /** 0 to 5. Null = 3 on the session's first big compound, else 0. */
  readonly warmups: number | null;
  /** Exercises sharing a group alternate, and rest only after the round. */
  readonly superset: string | null;
  /** How the last work set is done. Missing = a normal set. */
  readonly lastSet?: SetStyle;
}

export interface Routine {
  readonly id: string;
  readonly name: string;
  readonly exercises: readonly ExercisePlan[];
  /** Position in lists. */
  readonly order: number;
}

export type ProgramKind = 'list' | 'rotation' | 'block';

export interface BlockProgress {
  /** 4 to 8 weeks; the last one is the deload. */
  readonly weeks: number;
  /** 1-based. weeks + 1 means the block is finished. */
  readonly week: number;
  /** Indexes into `days` finished this week. */
  readonly done: readonly number[];
}

export interface Program {
  readonly id: string;
  readonly name: string;
  readonly kind: ProgramKind;
  /** Routine ids in order; null is a rest day. A list program ignores the order. */
  readonly days: readonly (string | null)[];
  /** Rotation: index in `days` the sequence continues from. */
  readonly position: number;
  /** Day the last session of this program was finished. */
  readonly lastDay: DayKey | null;
  readonly block: BlockProgress | null;
}

/** What effort is called on screen. It is stored as reps left either way. */
export type EffortScale = 'rpe' | 'rir';

export interface LiftingSettings {
  readonly activeProgramId: string | null;
  /** The starter routines were added once; deleting them all must not bring them back. */
  readonly seeded: boolean;
  readonly askEffort: boolean;
  /** Missing = RPE. */
  readonly effortScale?: EffortScale;
  readonly restSec: Readonly<Record<LiftType, number>>;
  readonly warmupRestSec: number;
  readonly sound: boolean;
  readonly lockScreen: boolean;
  readonly focusAlerts: boolean;
  /** Kept in the unit printed on the plate, so 45 lb is exactly 45. */
  readonly bar: { readonly lb: number; readonly kg: number };
  readonly plates: { readonly lb: readonly number[]; readonly kg: readonly number[] };
}

export const DEFAULT_LIFTING: LiftingSettings = {
  activeProgramId: null,
  seeded: false,
  askEffort: true,
  restSec: { compound: 180, 'two-muscle': 120, isolation: 90 },
  warmupRestSec: 60,
  sound: true,
  lockScreen: true,
  focusAlerts: true,
  bar: { lb: 45, kg: 20 },
  plates: { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] },
};

export const REP_RANGE: Readonly<Record<LiftType, readonly [number, number]>> = {
  compound: [6, 8],
  'two-muscle': [8, 12],
  isolation: [10, 16],
};

export const LIFT_TYPE_LABEL: Readonly<Record<LiftType, string>> = {
  compound: 'Big compound',
  'two-muscle': 'Two-muscle lift',
  isolation: 'Isolation',
};

/** A fresh plan for an exercise, from its lift type. */
export function planFor(e: Exercise, key: string, sets = e.liftType === 'compound' ? 4 : 3): ExercisePlan {
  const [repMin, repMax] = e.repRange ?? REP_RANGE[e.liftType];
  return {
    key,
    exerciseId: e.id,
    name: e.name,
    liftType: e.liftType,
    equipment: e.equipment,
    lowerBody: e.lowerBody,
    sets,
    repMin,
    repMax,
    stepKg: null,
    restSec: null,
    warmups: null,
    superset: null,
  };
}

/** Changing the lift type refills the range and clears overrides, so its defaults apply. */
export function withLiftType(plan: ExercisePlan, liftType: LiftType): ExercisePlan {
  const [repMin, repMax] = REP_RANGE[liftType];
  return { ...plan, liftType, repMin, repMax, stepKg: null, restSec: null };
}
