import type { LiftExercise, LiftSet, WorkoutKind, WorkoutSession } from './log';

/** Built-in mobility routines: stretching and yoga, one timer per hold. */
export interface MobilityStep {
  readonly name: string;
  readonly seconds: number;
  /** Do it on each side (the timer runs twice). */
  readonly perSide?: boolean;
}

export interface MobilityRoutine {
  readonly id: string;
  readonly title: string;
  readonly kind: 'stretch' | 'yoga';
  readonly steps: readonly MobilityStep[];
}

export const ROUTINES: readonly MobilityRoutine[] = [
  {
    id: 'post-lift',
    title: 'Post-lift stretch',
    kind: 'stretch',
    steps: [
      { name: 'Couch stretch', seconds: 45, perSide: true },
      { name: 'Pigeon', seconds: 45, perSide: true },
      { name: 'Hamstring fold', seconds: 60 },
      { name: 'Doorway chest stretch', seconds: 45, perSide: true },
      { name: 'Child pose with side reach', seconds: 60 },
    ],
  },
  {
    id: 'runner',
    title: 'Runner reset',
    kind: 'stretch',
    steps: [
      { name: 'Calf wall stretch', seconds: 45, perSide: true },
      { name: 'Half-kneeling hip flexor', seconds: 45, perSide: true },
      { name: 'Figure-four', seconds: 45, perSide: true },
      { name: 'Standing quad', seconds: 30, perSide: true },
      { name: 'Legs up the wall', seconds: 120 },
    ],
  },
  {
    id: 'morning-flow',
    title: 'Morning yoga flow',
    kind: 'yoga',
    steps: [
      { name: 'Cat-cow', seconds: 60 },
      { name: 'Downward dog', seconds: 45 },
      { name: 'Low lunge', seconds: 40, perSide: true },
      { name: 'Warrior II', seconds: 40, perSide: true },
      { name: 'Seated twist', seconds: 40, perSide: true },
      { name: 'Savasana', seconds: 120 },
    ],
  },
];

export const routineSeconds = (r: MobilityRoutine) => r.steps.reduce((a, s) => a + s.seconds * (s.perSide ? 2 : 1), 0);

/** Default rest between lifting sets, seconds. */
export const DEFAULT_REST_SEC = 120;

/** Most recent finished session's sets for an exercise, matched case-insensitively. */
export function lastSetsFor(sessions: readonly WorkoutSession[], exercise: string, excludeId?: string): readonly LiftSet[] | null {
  const key = exercise.trim().toLowerCase();
  const finished = sessions
    .filter((s) => s.kind === 'lift' && s.endedAt !== null && s.id !== excludeId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const s of finished) {
    const ex = s.exercises.find((e) => e.name.trim().toLowerCase() === key);
    const done = ex?.sets.filter((x) => x.done);
    if (done && done.length > 0) return done;
  }
  return null;
}

/** New exercise prefilled from last time (not ticked), or three empty sets. */
export function newExercise(sessions: readonly WorkoutSession[], name: string): LiftExercise {
  const last = lastSetsFor(sessions, name);
  const sets: LiftSet[] = last
    ? last.map((s) => ({ weightKg: s.weightKg, reps: s.reps, done: false }))
    : [0, 1, 2].map(() => ({ weightKg: null, reps: null, done: false }));
  return { name: name.trim(), sets };
}

export function volumeKg(exercises: readonly LiftExercise[]): number {
  return exercises.reduce(
    (a, e) => a + e.sets.reduce((b, s) => b + (s.done && s.weightKg && s.reps ? s.weightKg * s.reps : 0), 0),
    0,
  );
}

export const doneSets = (exercises: readonly LiftExercise[]) =>
  exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);

/** Exercise names used before, most recent first, for the add-exercise picker. */
export function knownExercises(sessions: readonly WorkoutSession[]): string[] {
  const seen = new Map<string, string>();
  const sorted = [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const s of sorted)
    for (const e of s.exercises) {
      const k = e.name.toLowerCase();
      if (!seen.has(k)) seen.set(k, e.name);
    }
  return [...seen.values()];
}

export const COMMON_LIFTS = [
  'Back squat',
  'Bench press',
  'Deadlift',
  'Overhead press',
  'Barbell row',
  'Pull-up',
  'Romanian deadlift',
  'Incline dumbbell press',
  'Lat pulldown',
  'Leg press',
] as const;

/** The last finished session of a kind, for "repeat last". */
export function lastSession(sessions: readonly WorkoutSession[], kind: WorkoutKind): WorkoutSession | null {
  return (
    [...sessions]
      .filter((s) => s.kind === kind && s.endedAt !== null)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null
  );
}

/** Pace in seconds per km, or null. */
export function pacePerKm(distanceKm: number | null, durationSec: number | null): number | null {
  if (!distanceKm || !durationSec || distanceKm <= 0) return null;
  return durationSec / distanceKm;
}

export function sessionMinutes(s: WorkoutSession, now: Date = new Date()): number {
  const end = s.endedAt ? new Date(s.endedAt) : now;
  return Math.max(0, (end.getTime() - new Date(s.startedAt).getTime()) / 60_000);
}

/** "4:32" from seconds. */
export function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}

export interface TimedHold {
  readonly name: string;
  readonly seconds: number;
}

/**
 * A routine as the list of timers the user actually runs: per-side steps
 * become a left and a right hold. MobilityProgress.done indexes this list.
 */
export function expandRoutine(r: MobilityRoutine): TimedHold[] {
  return r.steps.flatMap((s) =>
    s.perSide
      ? [
          { name: `${s.name}, left`, seconds: s.seconds },
          { name: `${s.name}, right`, seconds: s.seconds },
        ]
      : [{ name: s.name, seconds: s.seconds }],
  );
}

export const KM_PER_MI = 1.609344;
