import type { Exercise, ExercisePlan, LiftType, Program, Routine } from '@/domain/lifting';
import { planFor } from '@/domain/lifting';
import { exampleDay, sessionMinutes, setsPerMuscle, suggestPlans, suggestWeek, toggleLiftDay } from '@/domain/training';

/**
 * What the tests of S4-09 ask for. All of it is in `@/domain/training`. Weekdays are 0 Monday to 6 Sunday, as in SportList.
 *
 *   toggleLiftDay(days, day)               -> the days the person lifts, after a tap on that weekday, Monday first
 *   exampleDay(minutes)                    -> { warmupMin, lifts: { name, liftType, sets }[], minutes }: what fits in that time
 *   sessionMinutes(lifts)                  -> how long lifts take, warm-up counted, not rounded. Only liftType and sets are read
 *   suggestPlans(answers, library, newId)  -> the plans on the result page, as Option below. newId() gives a new id
 *   setsPerMuscle(lifts, find)             -> { [muscle]: sets }. find(exerciseId) gives the exercise
 *   suggestWeek(sports)                    -> the record WeekPattern of the contract, by weekday. The main sport comes first
 *
 * A plan is what the app already stores: one Program and its Routines. `program.days` is one week, Monday first, with null on
 * a day without lifting. Each lift has `rir` too: the effort to aim for, as reps left, which is how effort is stored.
 */
export { exampleDay, sessionMinutes, setsPerMuscle, suggestPlans, suggestWeek, toggleLiftDay };

export interface Answers {
  readonly liftDays: readonly number[];
  /** 30 to 90, in steps of 5. */
  readonly minutes: number;
  /** What it is mostly for: 1 strength, 3 both, 5 muscle. */
  readonly purpose: 1 | 2 | 3 | 4 | 5;
  /** The kinds of equipment there are, in the library's words. Null is a full gym, and [] is No gym, no kit. */
  readonly equipment: readonly string[] | null;
  /** Muscles to do more for, in the library's words. */
  readonly focus: readonly string[];
  /** Lifted before: new to it, on and off, or most weeks. */
  readonly past: 'new' | 'some' | 'most';
}
export type PlannedLift = ExercisePlan & { readonly rir: number };
export interface Option {
  readonly name: string;
  /** Fits your week best. */
  readonly best: boolean;
  readonly program: Program;
  readonly routines: readonly (Omit<Routine, 'exercises'> & { readonly exercises: readonly PlannedLift[] })[];
}

export const answers = (over: Partial<Answers> = {}): Answers => ({
  liftDays: [0, 2, 4],
  minutes: 60,
  purpose: 3,
  equipment: null,
  focus: [],
  past: 'some',
  ...over,
});

/** The days of a week with that many lifting days, for the counts the builder allows. */
export const LIFT_DAYS: readonly (readonly number[])[] = [
  [0, 3],
  [0, 2, 4],
  [0, 1, 3, 4],
  [0, 1, 2, 3, 4],
  [0, 1, 2, 3, 4, 5],
];

/** Ids that are the same on every run. */
export function ids() {
  let n = 0;
  return () => `id-${++n}`;
}

export const exercise = (
  id: string,
  main: readonly string[],
  helpers: readonly string[] = [],
  liftType: LiftType = 'two-muscle',
): Exercise => ({
  id,
  name: id,
  liftType,
  equipment: 'cable',
  lowerBody: false,
  primaryMuscles: main,
  secondaryMuscles: helpers,
});

export const sets = (e: Exercise, count: number): ExercisePlan => planFor(e, `key-${e.id}`, count);
