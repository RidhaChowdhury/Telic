/**
 * Things the user logs inside Telic (as opposed to RawHealthData, which is
 * read from Apple Health). Pure data: these shapes are stored on the phone,
 * synced to the backend as JSON, and read by the coach.
 */
import type { ExercisePlan } from './lifting/types';
import type { DayKey } from './types';

export type WeightUnit = 'lb' | 'kg';
export type Sex = 'male' | 'female';
export type Goal = 'lose' | 'maintain' | 'gain';
export type Intensity = 'gentle' | 'steady' | 'push';
export type TrainingFocus = 'lifting' | 'running' | 'hybrid' | 'general';
export type ActivityLevel = 'low' | 'moderate' | 'high';

export interface Profile {
  readonly sex: Sex | null;
  readonly birthYear: number | null;
  readonly heightCm: number | null;
  /** Latest body weight. Apple Health body mass overrides this when newer. */
  readonly weightKg: number | null;
  readonly targetWeightKg: number | null;
  readonly goal: Goal;
  readonly intensity: Intensity;
  readonly focus: TrainingFocus;
  readonly activity: ActivityLevel;
  readonly weightUnit: WeightUnit;
  /** "HH:MM" local. Null = infer from recent workouts. */
  readonly workoutTime: string | null;
  /** Coach notifications per day, 0-3. */
  readonly notificationsPerDay: number;
  readonly waterTargetMl: number;
  /** Under 18 or pregnant (onboarding, optional): weight-loss targets stay off. */
  readonly noLossTargets: boolean;
}

export const DEFAULT_PROFILE: Profile = {
  sex: null,
  birthYear: null,
  heightCm: null,
  weightKg: null,
  targetWeightKg: null,
  goal: 'maintain',
  intensity: 'steady',
  focus: 'general',
  activity: 'moderate',
  weightUnit: 'lb',
  workoutTime: null,
  notificationsPerDay: 2,
  waterTargetMl: 2500,
  noLossTargets: false,
};

export type FoodSource = 'search' | 'barcode' | 'recent' | 'quick';

/** Per-serving nutrition. Null macros mean the database did not say. */
export interface Nutrients {
  readonly kcal: number;
  readonly proteinG: number | null;
  readonly carbsG: number | null;
  readonly fatG: number | null;
}

/** A food as it comes from search, a barcode or the user's own quick add. */
export interface FoodItem {
  /** Stable key for recents: barcode, database id or "quick:<name>". */
  readonly key: string;
  readonly name: string;
  readonly brand: string | null;
  readonly servingLabel: string;
  readonly perServing: Nutrients;
  readonly barcode: string | null;
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface FoodEntry {
  readonly id: string;
  readonly day: DayKey;
  readonly at: string; // ISO
  readonly meal: Meal;
  readonly item: FoodItem;
  /** Number of servings. */
  readonly quantity: number;
  readonly source: FoodSource;
}

export type WorkoutKind = 'lift' | 'run' | 'mobility';

export interface LiftSet {
  /** Which set it is, and where it stands. The log gives both when it is saved, and they never change: see placeSets. */
  readonly id?: string;
  readonly order?: number;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly done: boolean;
  /** Missing on sets logged before warm-ups existed: those are work sets. */
  readonly kind?: 'work' | 'warmup';
  /** Reps left in reserve, 0 to 4 (4 means 4 or more). Null or missing = not logged. */
  readonly rir?: number | null;
  /** Missing = a normal set. A drop set goes on at once with less weight; a set to failure has no rep goal. */
  readonly style?: SetStyle;
  /** The second part of a drop set. Counts toward volume, never toward records or next time's weight. */
  readonly drop?: { readonly weightKg: number | null; readonly reps: number | null };
  /** The first part of a drop set is done and the second is under way. */
  readonly dropping?: boolean;
  /** It was finished and then opened again to change it: which parts had been lifted. Gone once it is done again. */
  readonly reopened?: 'set' | 'drop';
}

export type SetStyle = 'drop' | 'failure';

export interface LiftExercise {
  /** Which lift of the workout it is. Its sets are kept under it. Given by the log when it is saved. */
  readonly key?: string;
  readonly name: string;
  /** Library or custom exercise id. Missing on lifts typed in by name before the library. */
  readonly exerciseId?: string;
  /** The plan this was done under, copied when the session was built. */
  readonly plan?: ExercisePlan;
  readonly sets: readonly LiftSet[];
  /** Swapped for another lift after some sets were done: that lift's plan key. Its open sets are gone. */
  readonly swappedFor?: string;
  /** What the user wrote about this lift today. The newest one shows the next time the lift is done; '' clears it. */
  readonly note?: string;
  /** Skipped today: not offered, not counted, still in the routine. */
  readonly skipped?: boolean;
  /** Put off because its machine was taken: comes back after the lift done instead. */
  readonly later?: boolean;
}

export interface RunLog {
  readonly distanceKm: number | null;
  /** Moving time in seconds; null = use the session's clock. */
  readonly durationSec: number | null;
}

export interface MobilityProgress {
  readonly routineId: string;
  /** Indices of steps completed. */
  readonly done: readonly number[];
}

/** Where a lifting session came from. */
export interface SessionProgram {
  /** Null when a routine was started outside any program. */
  readonly programId: string | null;
  readonly routineId: string;
  /** Index in the program's days; null when started from the routine list. */
  readonly dayIndex: number | null;
  /** Block programs: 1-based week. */
  readonly week: number | null;
  /** Deload sessions never count for or against progression. */
  readonly deload: boolean;
  /** One set less on each lift, on a day to recover. Like a deload, it never counts for or against progression. */
  readonly lighter?: boolean;
}

/** A running rest. Kept on the session so it survives the app being closed; the clock decides what is left. */
export interface RestTimer {
  readonly startedAt: string; // ISO
  readonly endsAt: string; // ISO
  /** The set just finished, so the next one can be worked out. */
  readonly afterExercise: number;
  readonly afterSet: number;
}

/** What happened when the workout was written to Apple Health. */
export interface HealthLink {
  readonly status: 'saved' | 'linked' | 'declined' | 'failed';
  /** HealthKit UUID of the workout written, or of the Watch workout linked to. */
  readonly workoutId: string | null;
  readonly kcal: number | null;
}

export interface WorkoutSession {
  readonly id: string;
  readonly kind: WorkoutKind;
  readonly title: string;
  /** Local day the session started on. */
  readonly day: DayKey;
  readonly startedAt: string; // ISO
  readonly endedAt: string | null;
  readonly exercises: readonly LiftExercise[];
  readonly run: RunLog | null;
  readonly mobility: MobilityProgress | null;
  readonly notes: string;
  readonly program?: SessionProgram | null;
  readonly rest?: RestTimer | null;
  /** The set ticked most recently, so the screen stays on that exercise. */
  readonly lastSet?: { readonly exercise: number; readonly set: number } | null;
  /** Plan key of a lift the user chose to do next. Cleared when a set is done. */
  readonly upNext?: string | null;
  readonly health?: HealthLink | null;
  /** The summary asked whether to keep today's changes in the routine, and the user answered. */
  readonly changesAnswered?: boolean;
  /** Set on sessions read from another app's export, so importing twice adds nothing. */
  readonly importKey?: string;
}

export interface RecoveryCheck {
  readonly day: DayKey;
  /** When the user opened the recovery glance, ISO. */
  readonly viewedAt: string | null;
  /** 1 (rough) to 5 (great). */
  readonly feel: number | null;
  /** Always 0. Water is its own record now; the server and logs saved by older builds still have this field. */
  readonly waterMl: number;
}

/** What the coach has learned by asking. Null = not asked yet. */
export interface CoachPrefs {
  /** After a skipped planned workout: make it up, or adjust the week. */
  readonly onSkippedWorkout: 'push' | 'adjust' | null;
  /** After going over the calorie target: tighten tomorrow, or let it go. */
  readonly onMissedFood: 'tighten' | 'let-go' | null;
  /** Question ids the user dismissed with "ask me later", with the day. */
  readonly snoozed: Readonly<Record<string, DayKey>>;
}

export const DEFAULT_PREFS: CoachPrefs = { onSkippedWorkout: null, onMissedFood: null, snoozed: {} };

export const KG_PER_LB = 0.45359237;
export const toKg = (v: number, unit: WeightUnit) => (unit === 'kg' ? v : v * KG_PER_LB);
export const fromKg = (kg: number, unit: WeightUnit) => (unit === 'kg' ? kg : kg / KG_PER_LB);

/** Totals for one serving times quantity. */
export function entryNutrients(e: Pick<FoodEntry, 'item' | 'quantity'>): Nutrients {
  const q = e.quantity;
  const n = e.item.perServing;
  const m = (x: number | null) => (x === null ? null : x * q);
  return { kcal: n.kcal * q, proteinG: m(n.proteinG), carbsG: m(n.carbsG), fatG: m(n.fatG) };
}

export interface DayFood {
  readonly kcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly entries: number;
}

export function sumFood(entries: readonly FoodEntry[]): DayFood {
  return entries.reduce<DayFood>(
    (acc, e) => {
      const n = entryNutrients(e);
      return {
        kcal: acc.kcal + n.kcal,
        proteinG: acc.proteinG + (n.proteinG ?? 0),
        carbsG: acc.carbsG + (n.carbsG ?? 0),
        fatG: acc.fatG + (n.fatG ?? 0),
        entries: acc.entries + 1,
      };
    },
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, entries: 0 },
  );
}

/** Meal slot from local time: before 10:30 breakfast, before 15:00 lunch, after 17:00 dinner. */
export function mealFor(at: Date): Meal {
  const m = at.getHours() * 60 + at.getMinutes();
  if (m < 10 * 60 + 30) return 'breakfast';
  if (m < 15 * 60) return 'lunch';
  if (m >= 17 * 60) return 'dinner';
  return 'snack';
}

/** One changed record against another copy of it: which edit is later, and what is kept of each. */

const plain = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The same content, in whatever order its fields are. A field without a value is one that is not there. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameContent(x, b[i]));
  if (!plain(a) || !plain(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameContent(a[k], b[k]));
}

/** A moment later. The server takes two edits with one time for the same edit sent twice. */
export const justAfter = (iso: string) => new Date(Date.parse(iso) + 1).toISOString();

/** The time of an edit made now to a record last edited at `before`. */
export const editTime = (now: string, before: string | undefined) => (now === before ? justAfter(before) : now);

/** The server cuts an edit time that lies ahead to its own, so a phone does the same before it compares two. */
export const cutTo = (editedAt: string, now: string) => (editedAt > now ? now : editedAt);

/**
 * Two phones changed one record that holds many answers, such as the profile. Each keeps the fields it changed since
 * `base`, the copy both started from. Where both changed the same field, the later edit wins.
 */
export function mergeFields(mine: object, theirs: object, base: object, mineIsLater: boolean): object {
  const [m, t, b] = [mine, theirs, base] as Record<string, unknown>[] as [
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
  ];
  const kept = Object.keys(m).filter((k) => {
    if (sameContent(m[k], b[k])) return false;
    return mineIsLater || !(k in t) || sameContent(t[k], b[k]);
  });
  return { ...t, ...Object.fromEntries(kept.map((k) => [k, m[k]])) };
}

/** Opening Recovery makes a check with nothing in it. It must not hide how the person felt that day. */
export const fillCheck = (later: RecoveryCheck, earlier: RecoveryCheck): RecoveryCheck => ({
  ...later,
  viewedAt: later.viewedAt ?? earlier.viewedAt,
  feel: later.feel ?? earlier.feel,
});
