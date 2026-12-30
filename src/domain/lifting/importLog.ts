import { toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '../log';
import { workSets } from './progression';
import { normalName } from './session';
import { planFor, type Exercise, type ExercisePlan, type LiftType, type Routine } from './types';

/**
 * Reads MacroFactor's workout log export: one row per set, with the workout's
 * date and name repeated on each row. Columns are found by name, so their
 * order, extra columns and the unit in "Weight (lb)" don't matter.
 */
export interface ImportResult {
  readonly sessions: readonly WorkoutSession[];
  /** One per workout name, built from the last time it was done. */
  readonly routines: readonly Routine[];
  /** Exercises the library doesn't have. They become the user's own. */
  readonly customExercises: readonly Exercise[];
  /** Workouts already imported before. */
  readonly alreadyImported: number;
  /** Rows without reps: cardio, timed holds, blanks. */
  readonly skippedRows: number;
}

export type ImportProblem = 'empty' | 'not-a-workout-log';

export interface ImportOptions {
  readonly match: (name: string) => Exercise | null;
  readonly existing: {
    readonly sessions: readonly WorkoutSession[];
    readonly routines: readonly Routine[];
    readonly customExercises: readonly Exercise[];
  };
}

type Column = 'date' | 'workout' | 'exercise' | 'type' | 'weight' | 'reps' | 'rir' | 'duration';

const NAMES: Readonly<Record<Column, readonly string[]>> = {
  date: ['date'],
  workout: ['workout', 'workout name'],
  exercise: ['exercise', 'exercise name'],
  type: ['set type'],
  weight: ['weight'],
  reps: ['reps'],
  rir: ['rir'],
  duration: ['workout duration'],
};

const MAX_RIR = 4;
const DEFAULT_MINUTES = 60;

/** "Weight (lbs)" is the weight column, in pounds. */
function readHeader(row: readonly string[]): { at: Partial<Record<Column, number>>; pounds: boolean } {
  const at: Partial<Record<Column, number>> = {};
  let pounds = false;
  row.forEach((cell, i) => {
    const [, name = '', unit = ''] = /^([^(]*)(?:\(([^)]*)\))?/.exec(normalName(cell)) ?? [];
    const col = (Object.keys(NAMES) as Column[]).find((c) => NAMES[c].includes(name.trim()));
    if (!col || at[col] !== undefined) return;
    at[col] = i;
    if (col === 'weight') pounds = unit.startsWith('lb');
  });
  return { at, pounds };
}

const number = (s: string | undefined): number | null => {
  const n = Number((s ?? '').trim().replace(',', '.'));
  return (s ?? '').trim() === '' || !Number.isFinite(n) ? null : n;
};

/** "2024-01-15", "2024-01-15 17:05", "1/15/2024", or a spreadsheet day number. */
export function readDay(s: string): string | null {
  const text = s.trim();
  const pad = (n: string | number) => String(n).padStart(2, '0');
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (iso) return `${iso[1]}-${pad(iso[2]!)}-${pad(iso[3]!)}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (us) return `${us[3]}-${pad(us[1]!)}-${pad(us[2]!)}`;
  const serial = Number(text);
  if (serial > 30_000 && serial < 80_000) return new Date(Math.round((serial - 25_569) * 86_400_000)).toISOString().slice(0, 10);
  return null;
}

/** Stable, so the same workout gets the same id every time. */
function hash(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ s.charCodeAt(i), 0x5bd1e995);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const EQUIPMENT: readonly (readonly [RegExp, string])[] = [
  [/dumbbell/i, 'dumbbell'],
  [/smith/i, 'smith_machine'],
  [/barbell/i, 'barbell'],
  [/cable/i, 'cable'],
  [/machine|plate-loaded|pin-loaded/i, 'machine'],
  [/kettlebell/i, 'kettlebell'],
];

const LOWER = /squat|deadlift|leg|lunge|calf|hip|glute|hamstring|quad/i;
const COMPOUND = /squat|deadlift|bench press|overhead press|barbell row/i;
const ISOLATION = /curl|extension|raise|fly|flye|pushdown|kickback|shrug|crunch|pullover|adduct|abduct/i;

/** A custom exercise for a name the library doesn't know. The user can change any of it later. */
export function customFrom(name: string): Exercise {
  const liftType: LiftType = ISOLATION.test(name)
    ? 'isolation'
    : COMPOUND.test(name) && !/dumbbell|machine/i.test(name)
      ? 'compound'
      : 'two-muscle';
  return {
    id: `custom-${hash(normalName(name))}`,
    name: name.trim(),
    liftType,
    equipment: EQUIPMENT.find(([re]) => re.test(name))?.[1] ?? 'bodyweight',
    lowerBody: LOWER.test(name),
    primaryMuscles: [],
    secondaryMuscles: [],
    custom: true,
  };
}

interface Draft {
  readonly key: string;
  readonly day: string;
  readonly title: string;
  readonly minutes: number;
  readonly exercises: { exercise: Exercise; sets: LiftSet[] }[];
}

export function readWorkoutLog(
  rows: readonly (readonly string[])[],
  { match, existing }: ImportOptions,
): ImportResult | ImportProblem {
  const head = rows.findIndex((r) => r.some((c) => c.trim() !== ''));
  if (head < 0) return 'empty';
  const { at, pounds } = readHeader(rows[head]!);
  if (at.date === undefined || at.exercise === undefined || at.reps === undefined) return 'not-a-workout-log';

  const cell = (row: readonly string[], c: Column) => (at[c] === undefined ? '' : (row[at[c]!] ?? '').trim());
  const mine = new Map(existing.customExercises.map((e) => [normalName(e.name), e]));
  const created = new Map<string, Exercise>();
  const find = (name: string): Exercise => {
    const key = normalName(name);
    const known = mine.get(key) ?? created.get(key) ?? match(name);
    if (known) return known;
    const custom = customFrom(name);
    created.set(key, custom);
    return custom;
  };

  let skippedRows = 0;
  const drafts = new Map<string, Draft>();
  for (const row of rows.slice(head + 1)) {
    if (row.every((c) => c.trim() === '')) continue;
    const day = readDay(cell(row, 'date'));
    const name = cell(row, 'exercise');
    const reps = number(cell(row, 'reps'));
    if (!day || !name || reps === null || reps <= 0) {
      skippedRows++;
      continue;
    }
    const title = cell(row, 'workout') || 'Workout';
    const key = `macrofactor:${day}:${normalName(title)}`;
    let draft = drafts.get(key);
    if (!draft) {
      const sec = number(cell(row, 'duration'));
      draft = { key, day, title, minutes: sec && sec > 0 ? sec / 60 : DEFAULT_MINUTES, exercises: [] };
      drafts.set(key, draft);
    }
    const exercise = find(name);
    let slot = draft.exercises.find((e) => e.exercise.id === exercise.id);
    if (!slot) {
      slot = { exercise, sets: [] };
      draft.exercises.push(slot);
    }
    const weight = number(cell(row, 'weight'));
    const rir = number(cell(row, 'rir'));
    const warmup = /warm/i.test(cell(row, 'type'));
    slot.sets.push({
      // Assistance is exported as a negative weight. Telic logs those lifts by reps.
      weightKg: weight !== null && weight > 0 ? toKg(weight, pounds ? 'lb' : 'kg') : null,
      reps: Math.round(reps),
      done: true,
      kind: warmup ? 'warmup' : 'work',
      rir: warmup || rir === null ? null : Math.min(MAX_RIR, Math.max(0, Math.round(rir))),
    });
  }
  if (drafts.size === 0) return 'empty';

  const seen = new Set(existing.sessions.flatMap((s) => (s.importKey ? [s.importKey] : [])));
  const all = [...drafts.values()].sort((a, b) => a.day.localeCompare(b.day));
  const fresh = all.filter((d) => !seen.has(d.key));
  const sessions = fresh.map((d): WorkoutSession => {
    // The export has no time of day. Noon keeps the session on its own date in every time zone nearby.
    const [y, m, dd] = d.day.split('-').map(Number);
    const start = new Date(y!, m! - 1, dd!, 12);
    return {
      id: `import-${hash(d.key)}`,
      kind: 'lift',
      title: d.title,
      day: d.day,
      startedAt: start.toISOString(),
      endedAt: new Date(start.getTime() + d.minutes * 60_000).toISOString(),
      exercises: d.exercises.map(({ exercise, sets }): LiftExercise => ({ name: exercise.name, exerciseId: exercise.id, sets })),
      run: null,
      mobility: null,
      notes: '',
      importKey: d.key,
    };
  });

  const used = new Set(fresh.flatMap((d) => d.exercises.map((e) => e.exercise.id)));
  return {
    sessions,
    routines: routinesFrom(fresh, existing.routines),
    customExercises: [...created.values()].filter((e) => used.has(e.id)),
    alreadyImported: all.length - fresh.length,
    skippedRows,
  };
}

/** The newest version of each named workout. Routines you already have, even renamed, are left alone. */
function routinesFrom(drafts: readonly Draft[], existing: readonly Routine[]): Routine[] {
  const latest = new Map<string, Draft>();
  for (const d of drafts) latest.set(normalName(d.title), d);
  const taken = new Set(existing.map((r) => normalName(r.name)));
  const ids = new Set(existing.map((r) => r.id));
  const first = existing.reduce((n, r) => Math.max(n, r.order + 1), 0);
  return [...latest]
    .filter(([name]) => !taken.has(name))
    .map(([name, d], i) => ({
      id: `import-${hash(`routine:${name}`)}`,
      name: d.title,
      order: first + i,
      exercises: d.exercises.flatMap(({ exercise, sets }): ExercisePlan[] => {
        const work = workSets(sets);
        if (work.length === 0) return [];
        const warmups = Math.min(5, sets.length - work.length);
        return [{ ...planFor(exercise, exercise.id, Math.min(10, work.length)), warmups: warmups || null }];
      }),
    }))
    .filter((r) => r.exercises.length > 0 && !ids.has(r.id));
}
